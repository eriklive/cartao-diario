import {
  BACKUP_APP,
  BACKUP_SCHEMA_VERSION,
  BackupSchema,
  canonizarHabilidades,
  type Backup,
  type Dados,
} from '@cartao/shared/models';
import { normalizarResposta } from './registro';

export function criarBackup(dados: Dados, agora: Date): Backup {
  return { app: BACKUP_APP, schemaVersion: BACKUP_SCHEMA_VERSION, exportadoEm: agora.toISOString(), dados };
}

export function nomeArquivoBackup(data: string): string {
  return `cartao-diario-backup-${data}.json`;
}

export type LeituraBackup = { ok: true; backup: Backup } | { ok: false; erro: string };

type Bruto = Record<string, unknown>;

function ehObjeto(v: unknown): v is Bruto {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** Troca DEAR/MAN por DEAR MAN no campo `habilidades` de cada item, se for uma lista de textos. */
function canonizarItens(lista: unknown): unknown {
  if (!Array.isArray(lista)) return lista;
  return lista.map((item: unknown) => {
    if (!ehObjeto(item)) return item;
    const habilidades = item['habilidades'];
    if (!Array.isArray(habilidades) || !habilidades.every((h) => typeof h === 'string')) return item;
    return { ...item, habilidades: canonizarHabilidades(habilidades) };
  });
}

/**
 * Aviso único de nomes (UX 4.9): fica `pendente` quando a pessoa já tinha
 * registros (lápides contam: ela viu os nomes antigos) e o campo está vazio.
 * Mesmo critério na migração do backup e no upgrade do banco do aparelho.
 */
export function precisaAvisoNomes(
  perfil: { avisoNomesHabilidades?: unknown } | null | undefined,
  quantidadeRegistros: number,
): boolean {
  return !!perfil && quantidadeRegistros > 0 && perfil.avisoNomesHabilidades === undefined;
}

/**
 * 1 → 2: H e habilidades passam a ser do dia (os campos dos registros viram legado,
 * mantidos como estão), DEAR e MAN viram DEAR MAN e, se já havia registros,
 * o aviso único de nomes fica pendente.
 */
function migrar1para2(bruto: Bruto): Bruto {
  const dados = bruto['dados'];
  if (!ehObjeto(dados)) return bruto;
  const registros = dados['registros'];
  const perfil = dados['perfil'];
  const quantidade = Array.isArray(registros) ? registros.length : 0;
  return {
    ...bruto,
    dados: {
      ...dados,
      registros: canonizarItens(registros),
      dias: canonizarItens(dados['dias']),
      perfil:
        ehObjeto(perfil) && precisaAvisoNomes(perfil, quantidade)
          ? { ...perfil, avisoNomesHabilidades: 'pendente' }
          : perfil,
    },
  };
}

/**
 * 2 → 3: impulso e "agiu?" passam a aceitar `null` (linha marcada sem nota).
 * Nada muda nos dados: a versão sobe para que um app anterior recuse o backup
 * novo com a mensagem de "versão mais nova", em vez de falhar na validação.
 */
const migrar2para3 = (bruto: Bruto): Bruto => bruto;

/**
 * Migrações de versões antigas do backup: cada função leva da versão `n`
 * para `n + 1`.
 */
const MIGRACOES: Record<number, (bruto: Bruto) => Bruto> = { 1: migrar1para2, 2: migrar2para3 };

const NAO_E_BACKUP = 'Este arquivo não é um backup do Cartão Diário.';

/** Lê, migra, valida e normaliza um backup. Nunca lança exceção. */
export function lerBackup(conteudo: unknown): LeituraBackup {
  let bruto: unknown = conteudo;
  if (typeof conteudo === 'string') {
    try {
      bruto = JSON.parse(conteudo);
    } catch {
      return { ok: false, erro: NAO_E_BACKUP };
    }
  }
  if (!bruto || typeof bruto !== 'object' || (bruto as { app?: unknown }).app !== BACKUP_APP) {
    return { ok: false, erro: NAO_E_BACKUP };
  }

  let atual = bruto as Bruto;
  let versao = atual['schemaVersion'];
  if (typeof versao !== 'number' || !Number.isInteger(versao) || versao < 1) {
    return { ok: false, erro: NAO_E_BACKUP };
  }
  if (versao > BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      erro: 'Este backup foi feito por uma versão mais nova do app. Atualize o app e tente de novo.',
    };
  }
  while (versao < BACKUP_SCHEMA_VERSION) {
    const migrar = MIGRACOES[versao];
    if (!migrar) return { ok: false, erro: NAO_E_BACKUP };
    atual = { ...migrar(atual), schemaVersion: versao + 1 };
    versao += 1;
  }

  const resultado = BackupSchema.safeParse(atual);
  if (!resultado.success) {
    return { ok: false, erro: 'O backup está incompleto ou corrompido e não pode ser restaurado.' };
  }

  const { dados } = resultado.data;
  const ids = new Set(dados.comportamentos.map((c) => c.id));
  if (dados.registros.some((r) => !ids.has(r.comportamentoId))) {
    return { ok: false, erro: 'O backup tem respostas de comportamentos que não existem e não pode ser restaurado.' };
  }

  return {
    ok: true,
    backup: {
      ...resultado.data,
      dados: {
        ...dados,
        // Só ajusta "seguiu" pelo impulso (0 → não, sem nota → sem resposta): H e habilidades legados nunca são apagados.
        registros: dados.registros.map(normalizarResposta),
      },
    },
  };
}
