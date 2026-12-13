import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { ANOTACAO_MAX, DataLocalSchema, type DataLocal } from '@cartao/shared/models';

/** Prefixo das chaves no `localStorage`: `cd.espelho-anotacao.2026-12-09`. */
export const PREFIXO_ESPELHO_ANOTACAO = 'cd.espelho-anotacao.';

export interface EspelhoPendente {
  data: DataLocal;
  texto: string;
}

/**
 * Espelho de emergência da anotação do dia (RN10): uma cópia **síncrona** do
 * texto em `localStorage`, escrita antes de gravar no IndexedDB e apagada
 * depois do commit. Só existe enquanto a gravação não confirmou; se o app
 * morrer no meio, o store grava o espelho na próxima carga.
 *
 * Não é rascunho de produto: vive milissegundos. Sem `localStorage` (modo
 * privado, cota cheia, bloqueado), tudo vira no-op, sem erro.
 */
@Injectable({ providedIn: 'root' })
export class EspelhoAnotacao {
  private readonly janela = inject(DOCUMENT).defaultView;

  private get armazenamento(): Storage | null {
    try {
      return this.janela?.localStorage ?? null;
    } catch {
      return null;
    }
  }

  escrever(data: DataLocal, texto: string): void {
    try {
      this.armazenamento?.setItem(PREFIXO_ESPELHO_ANOTACAO + data, texto);
    } catch {
      // Cota cheia ou bloqueado: segue sem espelho.
    }
  }

  /**
   * Apaga o espelho da data. Com `texto`, só apaga se o espelho ainda for esse
   * texto: um texto mais novo, escrito enquanto este gravava, continua protegido.
   */
  apagar(data: DataLocal, texto?: string): void {
    try {
      const armazenamento = this.armazenamento;
      const chave = PREFIXO_ESPELHO_ANOTACAO + data;
      if (texto !== undefined && armazenamento?.getItem(chave) !== texto) return;
      armazenamento?.removeItem(chave);
    } catch {
      // Sem acesso: nada a apagar.
    }
  }

  /** Espelhos que ficaram (gravação não confirmada), com data válida e texto dentro do limite. */
  pendentes(): EspelhoPendente[] {
    const armazenamento = this.armazenamento;
    if (!armazenamento) return [];
    try {
      const pendentes: EspelhoPendente[] = [];
      for (const chave of this.chaves(armazenamento)) {
        const data = chave.slice(PREFIXO_ESPELHO_ANOTACAO.length);
        const texto = armazenamento.getItem(chave);
        if (texto === null || texto.length > ANOTACAO_MAX || !DataLocalSchema.safeParse(data).success) {
          armazenamento.removeItem(chave);
          continue;
        }
        pendentes.push({ data, texto });
      }
      return pendentes.sort((a, b) => a.data.localeCompare(b.data));
    } catch {
      return [];
    }
  }

  /** Apaga todos os espelhos (ao restaurar um backup). */
  limparTodos(): void {
    const armazenamento = this.armazenamento;
    if (!armazenamento) return;
    try {
      for (const chave of this.chaves(armazenamento)) armazenamento.removeItem(chave);
    } catch {
      // Sem acesso: nada a apagar.
    }
  }

  private chaves(armazenamento: Storage): string[] {
    const chaves: string[] = [];
    for (let i = 0; i < armazenamento.length; i++) {
      const chave = armazenamento.key(i);
      if (chave?.startsWith(PREFIXO_ESPELHO_ANOTACAO)) chaves.push(chave);
    }
    return chaves;
  }
}
