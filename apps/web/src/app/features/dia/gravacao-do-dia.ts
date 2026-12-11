import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import type { DataLocal } from '@cartao/shared/models';
import { CartaoStore } from '../../core/dados/cartao-store';

export type EstadoGravacao = 'ocioso' | 'salvando' | 'salvo' | 'erro';

/** Intervalo da gravação da anotação enquanto a pessoa digita. */
export const INTERVALO_ANOTACAO_MS = 600;
/** "Salvando…" só aparece se a gravação passar disso (evita piscar). */
export const ATRASO_SALVANDO_MS = 1000;

interface Falha {
  /** Anotação de uma data: uma gravação mais nova da mesma data substitui a falha antiga. */
  anotacao?: DataLocal;
  /** Ordem da gravação da anotação (a maior é a do texto mais novo). */
  sequencia?: number;
  refazer: () => Promise<void>;
}

/**
 * Estado de gravação da página do dia (decisão 4 do refinamento da #14).
 * Fornecido no componente da página: o store continua o único caminho para os
 * dados; aqui ficam o intervalo da anotação, a ordem das gravações, o estado
 * para o rodapé e o "tentar de novo".
 *
 * - `executar(acao)`: toques (marcar, nota, "agiu?"). Guarda a ação que falhou.
 * - `anotar(data, texto)`: grava ~600 ms depois do último caractere.
 * - `descarregar()`: grava agora o que estiver pendente. Chamado em
 *   `visibilitychange` (`hidden`), `pagehide`, na destruição e na troca de data.
 * - As gravações da anotação são em fila: um texto antigo nunca é gravado
 *   depois de um mais novo.
 */
@Injectable()
export class GravacaoDoDia {
  private readonly store = inject(CartaoStore);
  private readonly documento = inject(DOCUMENT);

  private readonly _estado = signal<EstadoGravacao>('ocioso');
  private readonly _textoPendente = signal<string | null>(null);
  private readonly falhas = signal<readonly Falha[]>([]);

  readonly estado = this._estado.asReadonly();
  /** Texto da anotação ainda não confirmado (aguardando, gravando ou com falha), para "Copiar anotação". */
  readonly textoPendente = this._textoPendente.asReadonly();
  readonly temFalha = computed(() => this.falhas().length > 0);

  /** Anotação esperando o intervalo. */
  private pendente: { data: DataLocal; texto: string } | null = null;
  private temporizadorAnotacao: ReturnType<typeof setTimeout> | null = null;
  private temporizadorSalvando: ReturnType<typeof setTimeout> | null = null;
  /** Fila das gravações da anotação. */
  private filaAnotacao: Promise<void> = Promise.resolve();
  /** Sequência da última anotação enviada à fila. */
  private ultimaSequencia = 0;
  private emAndamento = 0;

  constructor() {
    const janela = this.documento.defaultView;
    const aoMudarVisibilidade = () => {
      if (this.documento.visibilityState === 'hidden') void this.descarregar();
    };
    const aoSair = () => void this.descarregar();
    this.documento.addEventListener('visibilitychange', aoMudarVisibilidade);
    janela?.addEventListener('pagehide', aoSair);
    inject(DestroyRef).onDestroy(() => {
      this.documento.removeEventListener('visibilitychange', aoMudarVisibilidade);
      janela?.removeEventListener('pagehide', aoSair);
      void this.descarregar();
      this.pararSalvando();
    });
  }

  /** Grava um toque. Se falhar, a ação fica guardada para `tentarDeNovo()`. Devolve se gravou. */
  async executar(acao: () => Promise<void>): Promise<boolean> {
    return this.rodar(acao, { refazer: acao });
  }

  /** A pessoa digitou: grava depois do intervalo. Outra data pendente é gravada na hora. */
  anotar(data: DataLocal, texto: string): void {
    if (this.pendente && this.pendente.data !== data) void this.descarregar();
    this.pendente = { data, texto };
    this._textoPendente.set(texto);
    this.limparTemporizadorAnotacao();
    this.temporizadorAnotacao = setTimeout(() => void this.descarregar(), INTERVALO_ANOTACAO_MS);
  }

  /** Grava agora a anotação pendente, se houver. Resolve quando a fila da anotação esvazia. */
  descarregar(): Promise<void> {
    this.limparTemporizadorAnotacao();
    const pendente = this.pendente;
    this.pendente = null;
    if (pendente) this.enfileirarAnotacao(pendente.data, pendente.texto);
    return this.filaAnotacao;
  }

  /** Refaz, em ordem, o que falhou. Devolve se tudo gravou. */
  async tentarDeNovo(): Promise<boolean> {
    const falhas = this.falhas();
    this.falhas.set([]);
    let ok = true;
    for (const falha of falhas) {
      let gravou: boolean;
      if (falha.anotacao !== undefined) {
        // A anotação volta pela fila, para nunca passar à frente de um texto mais novo.
        this.enfileirar(falha);
        gravou = await this.esperarFila(falha);
      } else {
        gravou = await this.rodar(falha.refazer, falha);
      }
      if (!gravou) ok = false;
    }
    return ok;
  }

  private enfileirarAnotacao(data: DataLocal, texto: string): void {
    // O texto novo substitui a falha antiga da mesma data: ela não pode ser regravada depois dele.
    this.removerFalhasDaAnotacao(data);
    const sequencia = ++this.ultimaSequencia;
    this.enfileirar({ anotacao: data, sequencia, refazer: () => this.store.salvarAnotacao(data, texto) });
  }

  private enfileirar(falha: Falha): void {
    this.filaAnotacao = this.filaAnotacao.then(async () => {
      const ok = await this.rodar(falha.refazer, falha);
      // Confirmado o texto mais novo, e nada esperando o intervalo: não há mais o que copiar.
      if (ok && falha.sequencia === this.ultimaSequencia && !this.pendente) this._textoPendente.set(null);
    });
  }

  private async esperarFila(falha: Falha): Promise<boolean> {
    await this.filaAnotacao;
    return !this.falhas().includes(falha);
  }

  private async rodar(acao: () => Promise<void>, falha: Falha): Promise<boolean> {
    this.emAndamento++;
    this.iniciarSalvando();
    try {
      await acao();
      if (falha.anotacao !== undefined) this.removerFalhasDaAnotacao(falha.anotacao);
      return true;
    } catch (erro) {
      console.error('Falha ao gravar o dia', erro);
      this.registrarFalha(falha);
      return false;
    } finally {
      this.emAndamento--;
      if (!this.emAndamento) this.pararSalvando();
      this.atualizarEstado();
    }
  }

  private registrarFalha(falha: Falha): void {
    this.falhas.update((lista) => {
      const sem =
        falha.anotacao === undefined
          ? lista.filter((f) => f !== falha)
          : lista.filter((f) => f.anotacao !== falha.anotacao);
      return [...sem, falha];
    });
  }

  private removerFalhasDaAnotacao(data: DataLocal): void {
    this.falhas.update((lista) => lista.filter((f) => f.anotacao !== data));
  }

  private atualizarEstado(): void {
    if (this.falhas().length) this._estado.set('erro');
    else if (this.emAndamento) return;
    else this._estado.set('salvo');
  }

  private iniciarSalvando(): void {
    if (this.temporizadorSalvando !== null) return;
    this.temporizadorSalvando = setTimeout(() => {
      this.temporizadorSalvando = null;
      if (this.emAndamento && !this.falhas().length) this._estado.set('salvando');
    }, ATRASO_SALVANDO_MS);
  }

  private pararSalvando(): void {
    if (this.temporizadorSalvando === null) return;
    clearTimeout(this.temporizadorSalvando);
    this.temporizadorSalvando = null;
  }

  private limparTemporizadorAnotacao(): void {
    if (this.temporizadorAnotacao === null) return;
    clearTimeout(this.temporizadorAnotacao);
    this.temporizadorAnotacao = null;
  }
}
