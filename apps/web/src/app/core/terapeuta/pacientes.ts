import { Injectable, computed, inject, type Signal } from '@angular/core';
import { atualizarRecentes, filtrarPacientes, validarInicio } from '@cartao/shared/domain';
import {
  ID_PERFIL_TERAPEUTA,
  ID_RASCUNHO_PACIENTE,
  MENSAGENS_PACIENTE,
  PacienteSchema,
  type DocumentoBase,
  type Paciente,
  type PerfilTerapeuta,
  type RascunhoPaciente,
} from '@cartao/shared/models';
import { ErroDeValidacao } from '../dados/cartao-store';
import { novoId } from '../dados/ids';
import { Relogio } from '../relogio';
import { TerapeutaStore } from './terapeuta-store';

export type CamposPaciente = Pick<Paciente, 'nome' | 'inicioEm' | 'observacao' | 'contatos'>;

export type CamposRascunho = Pick<RascunhoPaciente, 'nome' | 'inicioEm' | 'observacao' | 'contatos'>;

export const TEXTO_FICHA_INEXISTENTE = 'Esta ficha não está mais neste aparelho.';
export const TEXTO_APAGAR_SO_ENCERRADO = 'Encerre o acompanhamento antes de apagar.';

/** Pacientes sobre a coleção cifrada do modo. Com o modo bloqueado, tudo está vazio. */
@Injectable({ providedIn: 'root' })
export class PacientesStore {
  private readonly store = inject(TerapeutaStore);
  private readonly relogio = inject(Relogio);

  readonly pacientes = this.store.colecao<Paciente>('paciente');
  readonly ativos = computed(() => filtrarPacientes(this.pacientes(), 'ativos'));
  readonly encerrados = computed(() => filtrarPacientes(this.pacientes(), 'encerrados'));
  /** Fichas de ativos abertas por último, no máximo 3. */
  readonly recentes = computed(() => {
    const ativos = new Map(this.ativos().map((p) => [p.id, p]));
    return (this.store.perfil()?.recentes ?? []).flatMap((id) => ativos.get(id) ?? []);
  });

  paciente(id: string): Signal<Paciente | undefined> {
    return computed(() => this.pacientes().find((p) => p.id === id));
  }

  async criarPaciente(campos: Partial<CamposPaciente> & Pick<CamposPaciente, 'nome'>): Promise<string> {
    const agora = this.relogio.instante();
    const paciente = this.validar({
      contatos: [],
      ...campos,
      id: novoId(),
      tipo: 'paciente',
      diarioIds: [],
      criadoEm: agora,
      atualizadoEm: agora,
    });
    // O cadastro salvo leva o rascunho junto, na mesma transação.
    await this.store.alterar(() => ({ salvar: [paciente], remover: [ID_RASCUNHO_PACIENTE], mudanca: true }));
    return paciente.id;
  }

  /** O cadastro começado e não salvo, se houver. */
  rascunho(): CamposRascunho | undefined {
    return this.store.documentos().find((d) => d.id === ID_RASCUNHO_PACIENTE) as CamposRascunho | undefined;
  }

  /** Não conta como mudança nos dados (não dispara o lembrete de backup). */
  guardarRascunho(campos: CamposRascunho): Promise<void> {
    const agora = this.relogio.instante();
    const rascunho = { ...campos, id: ID_RASCUNHO_PACIENTE, tipo: 'rascunho', criadoEm: agora, atualizadoEm: agora };
    return this.store.alterar(() => ({ salvar: [rascunho], mudanca: false }));
  }

  descartarRascunho(): Promise<void> {
    return this.store.alterar(() => ({ remover: [ID_RASCUNHO_PACIENTE], mudanca: false }));
  }

  /** Muda só os campos recebidos; um campo recebido como `undefined` é apagado. */
  atualizarPaciente(id: string, campos: Partial<CamposPaciente>): Promise<void> {
    return this.mudar(id, (atual) => ({ ...atual, ...campos }));
  }

  encerrar(id: string): Promise<void> {
    return this.mudar(id, (atual) => ({ ...atual, encerradoEm: this.relogio.hoje() }));
  }

  reativar(id: string): Promise<void> {
    return this.mudar(id, ({ encerradoEm: _, ...atual }) => atual);
  }

  /** Só de um encerrado: some o paciente, o que é dele e o id dos recentes, numa transação só. */
  apagarDeVez(id: string): Promise<void> {
    return this.store.removerPorPaciente(id, (documentos) => {
      if (!this.achar(documentos, id).encerradoEm) throw new ErroDeValidacao(TEXTO_APAGAR_SO_ENCERRADO);
      const perfil = this.perfilDe(documentos);
      return {
        remover: [id],
        salvar: perfil?.recentes.includes(id) ? [{ ...perfil, recentes: perfil.recentes.filter((r) => r !== id) }] : [],
      };
    });
  }

  /** Anota a ficha aberta em "Abertos recentemente". Não conta como mudança nos dados. */
  marcarAberto(id: string): Promise<void> {
    return this.store.alterar((documentos) => {
      const perfil = this.perfilDe(documentos);
      const ativo = !this.achar(documentos, id).encerradoEm;
      if (!perfil || !ativo || perfil.recentes[0] === id) return { mudanca: false };
      return { salvar: [{ ...perfil, recentes: atualizarRecentes(perfil.recentes, id) }], mudanca: false };
    });
  }

  definirNome(nome: string): Promise<void> {
    return this.store.definirNome(nome);
  }

  /* Interno */

  private mudar(id: string, mudanca: (atual: Paciente) => Record<string, unknown>): Promise<void> {
    return this.store.alterar((documentos) => {
      const atual = this.achar(documentos, id);
      const novo = this.validar({ ...mudanca(atual), atualizadoEm: this.relogio.instante() });
      return { salvar: [novo], mudanca: true };
    });
  }

  private validar(dados: Record<string, unknown>): Paciente {
    const lido = PacienteSchema.safeParse(dados);
    if (!lido.success) throw new ErroDeValidacao(lido.error.issues[0]?.message ?? 'Confira os dados da ficha.');
    const { inicioEm } = lido.data;
    if (inicioEm && !validarInicio(inicioEm, this.relogio.hoje())) {
      throw new ErroDeValidacao(MENSAGENS_PACIENTE.inicioFuturo);
    }
    return lido.data;
  }

  private achar(documentos: readonly DocumentoBase[], id: string): Paciente {
    const paciente = documentos.find((d) => d.id === id && d.tipo === 'paciente' && !d.removidoEm);
    if (!paciente) throw new ErroDeValidacao(TEXTO_FICHA_INEXISTENTE);
    return paciente as Paciente;
  }

  private perfilDe(documentos: readonly DocumentoBase[]): PerfilTerapeuta | undefined {
    return documentos.find((d) => d.id === ID_PERFIL_TERAPEUTA) as PerfilTerapeuta | undefined;
  }
}
