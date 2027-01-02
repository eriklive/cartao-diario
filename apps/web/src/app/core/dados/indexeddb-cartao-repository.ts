import Dexie, { type EntityTable, type Table, type Transaction } from 'dexie';
import {
  canonizarHabilidades,
  type Comportamento,
  type Dados,
  type Dia,
  type Fechamento,
  type Perfil,
  type Registro,
} from '@cartao/shared/models';
import { precisaAvisoNomes } from '@cartao/shared/domain';
import {
  CartaoRepository,
  type Inscricao,
  type MotivoDesatualizado,
  type Mudancas,
  type Observavel,
} from './cartao-repository';
import { novoId } from './ids';

const CHAVE_PERFIL = 'perfil';

/** Índices da versão 1. Nunca altere uma versão publicada. */
export const ESQUEMA_V1 = {
  perfil: '',
  comportamentos: 'id, tipo',
  dias: 'data',
  registros: '[data+comportamentoId], data, comportamentoId',
  fechamentos: 'semanaInicio',
} as const;

function canonizarCampo(item: { habilidades?: unknown }): void {
  const h = item.habilidades;
  if (Array.isArray(h) && h.every((x) => typeof x === 'string')) item.habilidades = canonizarHabilidades(h);
}

/** Upgrade 1 → 2, idempotente. Nada é apagado: só os ids DEAR/MAN mudam. */
async function migrarParaV2(tx: Transaction): Promise<void> {
  await tx.table('registros').toCollection().modify(canonizarCampo);
  await tx.table('dias').toCollection().modify(canonizarCampo);
  const perfil: Perfil | undefined = await tx.table('perfil').get(CHAVE_PERFIL);
  // Mesmo critério do backup 1 → 2: registros com lápide também contam.
  if (precisaAvisoNomes(perfil, await tx.table('registros').count())) {
    await tx.table('perfil').put({ ...perfil, avisoNomesHabilidades: 'pendente' }, CHAVE_PERFIL);
  }
}

/** Upgrade 2 → 3, idempotente: o perfil existente ganha o identificador do diário. */
async function migrarParaV3(tx: Transaction): Promise<void> {
  const perfil: Perfil | undefined = await tx.table('perfil').get(CHAVE_PERFIL);
  if (perfil && !perfil.diarioId) await tx.table('perfil').put({ ...perfil, diarioId: novoId() }, CHAVE_PERFIL);
}

export class BancoCartao extends Dexie {
  perfil!: Table<Perfil, string>;
  comportamentos!: EntityTable<Comportamento, 'id'>;
  dias!: EntityTable<Dia, 'data'>;
  registros!: Table<Registro, [string, string]>;
  fechamentos!: EntityTable<Fechamento, 'semanaInicio'>;

  constructor(nome = 'cartao-diario') {
    super(nome);
    // Novas versões entram aqui com .upgrade(); nunca altere uma versão publicada.
    this.version(1).stores(ESQUEMA_V1);
    // 2: DEAR e MAN viram DEAR MAN e, se já havia registros, o aviso de nomes fica pendente.
    // Índices iguais aos da 1: a versão existe pelo upgrade.
    this.version(2).stores(ESQUEMA_V1).upgrade(migrarParaV2);
    // 3: o perfil ganha `diarioId`.
    this.version(3).stores(ESQUEMA_V1).upgrade(migrarParaV3);

    // Outra aba abriu uma versão mais nova: fecha para não travar o upgrade dela.
    this.on('versionchange', () => {
      this.close();
      this.avisarDesatualizado('desatualizado');
    });
    // Esta aba quer subir a versão, mas outra (antiga) não fechou o banco.
    this.on('blocked', (evento) => {
      console.warn('Atualização do banco bloqueada por outra aba aberta', evento);
      this.avisarDesatualizado('bloqueado');
    });
  }

  private readonly aoDesatualizar = new Set<(motivo: MotivoDesatualizado) => void>();

  /** Avisa quando outra janela impede esta de usar o banco (ver `CartaoRepository`). */
  escutarDesatualizado(fn: (motivo: MotivoDesatualizado) => void): Inscricao {
    this.aoDesatualizar.add(fn);
    return { unsubscribe: () => this.aoDesatualizar.delete(fn) };
  }

  private avisarDesatualizado(motivo: MotivoDesatualizado): void {
    for (const fn of this.aoDesatualizar) fn(motivo);
  }

  get tabelas() {
    return [this.perfil, this.comportamentos, this.dias, this.registros, this.fechamentos];
  }
}

export class IndexedDbCartaoRepository extends CartaoRepository {
  private readonly banco: BancoCartao;
  /** Avisa outras abas/janelas do app que os dados mudaram (não chega na própria). */
  private readonly canal: BroadcastChannel | null;

  constructor(banco?: BancoCartao) {
    super();
    this.banco = banco ?? new BancoCartao();
    this.canal = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`${this.banco.name}-mudancas`);
  }

  override observar(): Observavel<Dados> {
    return {
      subscribe: ({ next, error }) => {
        let ativo = true;
        const carregar = () =>
          this.lerTudo().then(
            (dados) => ativo && next?.(dados),
            (erro) => ativo && error?.(erro),
          );
        void carregar();
        this.canal?.addEventListener('message', carregar);
        return {
          unsubscribe: () => {
            ativo = false;
            this.canal?.removeEventListener('message', carregar);
          },
        };
      },
    };
  }

  override escutarDesatualizado(fn: (motivo: MotivoDesatualizado) => void): Inscricao {
    return this.banco.escutarDesatualizado(fn);
  }

  override async lerTudo(): Promise<Dados> {
    const b = this.banco;
    return b.transaction('r', b.tabelas, async () => {
      const [perfil, comportamentos, dias, registros, fechamentos] = await Promise.all([
        b.perfil.get(CHAVE_PERFIL),
        b.comportamentos.toArray(),
        b.dias.toArray(),
        b.registros.toArray(),
        b.fechamentos.toArray(),
      ]);
      return { perfil: perfil ?? null, comportamentos, dias, registros, fechamentos };
    });
  }

  override async salvar(m: Mudancas): Promise<void> {
    const b = this.banco;
    await b.transaction('rw', b.tabelas, async () => {
      if (m.perfil) await b.perfil.put(m.perfil, CHAVE_PERFIL);
      if (m.comportamentos?.length) await b.comportamentos.bulkPut(m.comportamentos);
      if (m.registros?.length) await b.registros.bulkPut(m.registros);
      if (m.dias?.length) await b.dias.bulkPut(m.dias);
      if (m.fechamentos?.length) await b.fechamentos.bulkPut(m.fechamentos);
    });
    this.canal?.postMessage('salvo');
  }

  override async substituirTudo(dados: Dados): Promise<void> {
    const b = this.banco;
    await b.transaction('rw', b.tabelas, async () => {
      await Promise.all(b.tabelas.map((t) => t.clear()));
      if (dados.perfil) await b.perfil.put(dados.perfil, CHAVE_PERFIL);
      await b.comportamentos.bulkPut(dados.comportamentos);
      await b.registros.bulkPut(dados.registros);
      await b.dias.bulkPut(dados.dias);
      await b.fechamentos.bulkPut(dados.fechamentos);
    });
    this.canal?.postMessage('substituido');
  }
}
