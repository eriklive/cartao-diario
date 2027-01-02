import { Injectable, computed, inject, signal, type Signal } from '@angular/core';
import {
  DocumentoBaseSchema,
  DocumentoTerapeutaSchema,
  ID_PERFIL_TERAPEUTA,
  NOME_TERAPEUTA_MAX,
  PerfilTerapeutaSchema,
  type DocumentoBase,
  type PerfilTerapeuta,
} from '@cartao/shared/models';
import { ErroDeValidacao } from '../dados/cartao-store';
import { Relogio } from '../relogio';

export const MENSAGEM_SEM_ESPACO =
  'Não deu para salvar neste celular: falta espaço ou o navegador não deixou. Nada foi alterado. Libere espaço e tente de novo.';

/** Grava e apaga numa só transação, já cifrando. Vem da sessão: o store não conhece a chave. */
export type Gravador = (documentos: DocumentoBase[], idsRemovidos: string[]) => Promise<void>;

interface Aberto {
  documentos: DocumentoBase[];
  gravar: Gravador;
  /** Uma gravação de cada vez: cada uma parte do resultado da anterior. */
  fila: Promise<unknown>;
}

export interface Alteracao {
  salvar?: DocumentoBase[];
  remover?: string[];
  /** Conta como mudança nos dados (avança `ultimaMudancaEm`, usado pelo lembrete de backup). */
  mudanca: boolean;
}

const TIPOS_CONHECIDOS: ReadonlySet<string> = new Set(
  DocumentoTerapeutaSchema.options.map((esquema) => esquema.shape.tipo.value),
);

/** Tipo conhecido é validado pelo formato dele; tipo desconhecido, só pelos campos comuns. */
export function validarDocumento(documento: DocumentoBase): DocumentoBase {
  const esquema = TIPOS_CONHECIDOS.has(documento.tipo) ? DocumentoTerapeutaSchema : DocumentoBaseSchema;
  const lido = esquema.safeParse(documento);
  if (!lido.success) throw new ErroDeValidacao('Não foi possível salvar. Confira os dados e tente de novo.');
  return lido.data;
}

/** Documentos do modo decifrados, em signals. As telas leem daqui e chamam as ações. */
@Injectable({ providedIn: 'root' })
export class TerapeutaStore {
  private readonly relogio = inject(Relogio);
  private readonly _documentos = signal<readonly DocumentoBase[]>([]);
  private aberto: Aberto | null = null;

  readonly documentos = this._documentos.asReadonly();
  readonly perfil = computed<PerfilTerapeuta | null>(() => {
    const lido = PerfilTerapeutaSchema.safeParse(this._documentos().find((d) => d.id === ID_PERFIL_TERAPEUTA));
    return lido.success ? lido.data : null;
  });

  /** Documentos vivos de um tipo. */
  colecao<T extends DocumentoBase>(tipo: string): Signal<T[]> {
    return computed(() => this._documentos().filter((d) => d.tipo === tipo && !d.removidoEm) as T[]);
  }

  /* Chamados pela sessão */

  abrir(documentos: DocumentoBase[], gravar: Gravador): void {
    this.aberto = { documentos, gravar, fila: Promise.resolve() };
    this._documentos.set(documentos);
  }

  /** Relê o que está no banco (outra aba gravou), depois das gravações em andamento. */
  recarregar(ler: () => Promise<DocumentoBase[]>): Promise<void> {
    const aberto = this.aberto;
    if (!aberto) return Promise.resolve();
    return this.naFila(aberto, async () => this.publicar(aberto, await ler()));
  }

  /** Bloqueio: nada decifrado fica nos signals. Gravações já pedidas terminam. */
  limpar(): void {
    this.aberto = null;
    this._documentos.set([]);
  }

  /* Ações */

  /** `mudanca: false` para o que não é dado novo (ex.: abertos recentemente, data do backup). */
  salvar(documentos: DocumentoBase[], { mudanca = true } = {}): Promise<void> {
    return this.escrever(() => ({ salvar: documentos, mudanca }));
  }

  remover(ids: string[]): Promise<void> {
    return this.escrever(() => ({ remover: ids, mudanca: true }));
  }

  /** Restauração: os documentos passam a ser exatamente estes, numa só transação e com a chave atual. */
  substituirTudo(documentos: DocumentoBase[]): Promise<void> {
    const ficam = new Set(documentos.map((d) => d.id));
    return this.escrever((atuais) => ({
      salvar: documentos,
      remover: atuais.filter((d) => !ficam.has(d.id)).map((d) => d.id),
      mudanca: false,
    }));
  }

  /**
   * Anota a data do último backup nos dados abertos agora, mesmo que o modo
   * bloqueie até lá (a chave só é solta quando a gravação pedida termina).
   */
  prepararRegistroDeBackup(): (instante: string) => Promise<void> {
    const aberto = this.aberto;
    return (instante) =>
      this.escrever(
        (documentos) => ({
          salvar: [{ ...this.exigirPerfil(documentos), ultimoBackupEm: instante, atualizadoEm: instante }],
          mudanca: false,
        }),
        aberto,
      );
  }

  /** Grava e apaga a partir do que está guardado na hora da vez na fila (sem perder gravações em andamento). */
  alterar(montar: (documentos: readonly DocumentoBase[]) => Alteracao): Promise<void> {
    return this.escrever(montar);
  }

  /**
   * Apaga tudo o que é de um paciente (todo documento com este `pacienteId`).
   * `junto` acrescenta o que mais sai ou muda na mesma transação.
   */
  removerPorPaciente(
    pacienteId: string,
    junto?: (documentos: readonly DocumentoBase[]) => Pick<Alteracao, 'salvar' | 'remover'>,
  ): Promise<void> {
    return this.escrever((documentos) => {
      const extra = junto?.(documentos);
      const doPaciente = documentos.filter((d) => d['pacienteId'] === pacienteId).map((d) => d.id);
      return { salvar: extra?.salvar, remover: [...doPaciente, ...(extra?.remover ?? [])], mudanca: true };
    });
  }

  async definirNome(nome: string): Promise<void> {
    const limpo = nome.trim();
    if (limpo.length > NOME_TERAPEUTA_MAX) {
      throw new ErroDeValidacao(`Use até ${NOME_TERAPEUTA_MAX} caracteres.`);
    }
    await this.escrever((documentos) => {
      const { nome: _, ...perfil } = this.exigirPerfil(documentos);
      return {
        salvar: [{ ...perfil, ...(limpo ? { nome: limpo } : {}), atualizadoEm: this.relogio.instante() }],
        mudanca: true,
      };
    });
  }

  /* Interno */

  private exigirPerfil(documentos: readonly DocumentoBase[]): DocumentoBase {
    const perfil = documentos.find((d) => d.id === ID_PERFIL_TERAPEUTA);
    if (!perfil) throw new ErroDeValidacao('Não foi possível salvar. Tente de novo.');
    return perfil;
  }

  private async escrever(
    montar: (documentos: readonly DocumentoBase[]) => Alteracao,
    aberto = this.aberto,
  ): Promise<void> {
    if (!aberto) throw new ErroDeValidacao('O modo está bloqueado. Digite o PIN para continuar.');
    await this.naFila(aberto, async () => {
      const alteracao = montar(aberto.documentos);
      const remover = (alteracao.remover ?? []).filter((id) => id !== ID_PERFIL_TERAPEUTA);
      let salvar = alteracao.salvar ?? [];
      if (alteracao.mudanca) {
        const agora = this.relogio.instante();
        const perfil = salvar.find((d) => d.id === ID_PERFIL_TERAPEUTA) ?? this.exigirPerfil(aberto.documentos);
        salvar = [
          ...salvar.filter((d) => d.id !== ID_PERFIL_TERAPEUTA),
          { ...perfil, ultimaMudancaEm: agora, atualizadoEm: agora },
        ];
      }
      salvar = salvar.map(validarDocumento);
      try {
        await aberto.gravar(salvar, remover);
      } catch (erro) {
        console.error('Falha ao gravar os dados do modo', erro);
        throw new ErroDeValidacao(MENSAGEM_SEM_ESPACO);
      }
      const porId = new Map(aberto.documentos.map((d) => [d.id, d]));
      for (const id of remover) porId.delete(id);
      for (const d of salvar) porId.set(d.id, d);
      this.publicar(aberto, [...porId.values()]);
    });
  }

  private publicar(aberto: Aberto, documentos: DocumentoBase[]): void {
    aberto.documentos = documentos;
    if (this.aberto === aberto) this._documentos.set(documentos);
  }

  private naFila(aberto: Aberto, tarefa: () => Promise<void>): Promise<void> {
    const feita = aberto.fila.then(tarefa);
    aberto.fila = feita.catch(() => undefined);
    return feita;
  }
}
