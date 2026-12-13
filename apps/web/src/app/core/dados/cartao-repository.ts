import type { Comportamento, Dados, Dia, Fechamento, Perfil, Registro } from '@cartao/shared/models';

export interface Inscricao {
  unsubscribe(): void;
}

export interface Observavel<T> {
  subscribe(observer: { next?: (valor: T) => void; error?: (erro: unknown) => void }): Inscricao;
}

/** Gravações que acontecem juntas, numa só transação. Tudo é upsert. */
export interface Mudancas {
  perfil?: Perfil;
  comportamentos?: Comportamento[];
  registros?: Registro[];
  dias?: Dia[];
  fechamentos?: Fechamento[];
}

export type MotivoDesatualizado = 'desatualizado' | 'bloqueado';

/**
 * Onde os dados moram. Hoje: IndexedDB no aparelho. Na fase com servidor,
 * outra implementação (local + sincronização) entra no lugar e as telas não mudam.
 */
export abstract class CartaoRepository {
  /**
   * Emite tudo ao assinar e de novo quando outra aba ou janela do app muda
   * os dados (o volume é pequeno: anos cabem em memória). As gravações desta
   * aba não voltam por aqui: o store já as aplica na memória após o commit.
   */
  abstract observar(): Observavel<Dados>;
  abstract lerTudo(): Promise<Dados>;
  abstract salvar(mudancas: Mudancas): Promise<void>;
  /** Restauração de backup: apaga tudo e grava `dados`, atomicamente. */
  abstract substituirTudo(dados: Dados): Promise<void>;
  /**
   * Avisa quando o banco não pode ser usado por causa de outra janela:
   * `desatualizado` = outra janela abriu uma versão mais nova (esta precisa
   * recarregar); `bloqueado` = esta quer subir a versão e outra, antiga, não
   * fechou o banco. Padrão: nunca acontece.
   */
  escutarDesatualizado(_fn: (motivo: MotivoDesatualizado) => void): Inscricao {
    return { unsubscribe: () => undefined };
  }
}
