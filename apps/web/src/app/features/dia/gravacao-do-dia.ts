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
  /** Texto da anotação, para voltar ao espelho ao tentar de novo. */
  texto?: string;
  /** Toque: um toque mais novo com a mesma chave (ex.: a mesma linha) substitui a falha antiga. */
  chave?: string;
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
 * - `executar(acao, chave?)`: toques (marcar, nota, "agiu?"). Guarda a ação
 *   que falhou; com `chave`, um toque mais novo da mesma chave a substitui.
 * - `anotar(data, texto)`: escreve o espelho na hora e grava ~600 ms depois
 *   do último caractere.
 * - `descarregar()`: grava agora o que estiver pendente. Chamado em
 *   `visibilitychange` (`hidden`), `pagehide`, na destruição e na troca de data.
 * - As gravações da anotação são em fila: um texto antigo nunca é gravado
 *   depois de um mais novo. O espelho é escrito quando o texto chega (tecla e
 *   entrada na fila), não quando chega a vez dele na fila.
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
  private readonly _falhasRegistradas = signal(0);
  /** Cresce a cada falha nova (mesmo se outra já estava pendente): a tela mostra o aviso de novo. */
  readonly falhasRegistradas = this._falhasRegistradas.asReadonly();

  /** Anotação esperando o intervalo. */
  private pendente: { data: DataLocal; texto: string } | null = null;
  private temporizadorAnotacao: ReturnType<typeof setTimeout> | null = null;
  private temporizadorSalvando: ReturnType<typeof setTimeout> | null = null;
  /** Fila das gravações da anotação. */
  private filaAnotacao: Promise<void> = Promise.resolve();
  /** Sequência da última anotação enviada à fila. */
  private ultimaSequencia = 0;
  private emAndamento = 0;
  /** Toque mais novo por chave: um mais antigo que falhe depois dele não volta para a lista. */
  private readonly ultimoToque = new Map<string, Falha>();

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

  /**
   * Grava um toque. Se falhar, a ação fica guardada para `tentarDeNovo()`.
   * Com `chave`, gravar outro toque da mesma chave (com sucesso ou não)
   * descarta a falha antiga, para ela nunca ser refeita por cima do mais novo.
   * Devolve se gravou.
   */
  async executar(acao: () => Promise<void>, chave?: string): Promise<boolean> {
    const falha: Falha = { refazer: acao, chave };
    if (chave !== undefined) {
      this.ultimoToque.set(chave, falha);
      this.falhas.update((lista) => lista.filter((f) => f.chave !== chave));
    }
    return this.rodar(acao, falha);
  }

  /** A pessoa digitou: grava depois do intervalo. Outra data pendente é gravada na hora. */
  anotar(data: DataLocal, texto: string): void {
    if (this.pendente && this.pendente.data !== data) void this.descarregar();
    this.pendente = { data, texto };
    this._textoPendente.set(texto);
    // Cobre o intervalo: se o app morrer antes dele (iOS sem pagehide), o espelho já tem o texto.
    this.store.espelharAnotacao(data, texto);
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
        if (falha.texto !== undefined) this.store.espelharAnotacao(falha.anotacao, falha.texto);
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
    // Na hora, mesmo com uma gravação anterior em andamento: o espelho sempre tem o texto mais novo.
    this.store.espelharAnotacao(data, texto);
    this.enfileirar({
      anotacao: data,
      texto,
      sequencia,
      // Sem espelhar de novo: quando chegar a vez, o espelho pode já ter um texto mais novo.
      refazer: () => this.store.salvarAnotacao(data, texto, { espelhar: false }),
    });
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
      // O toque mais novo da chave gravou: nada mais a proteger, e o mapa não cresce.
      if (falha.chave !== undefined && this.ultimoToque.get(falha.chave) === falha)
        this.ultimoToque.delete(falha.chave);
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
    if (falha.chave !== undefined && this.ultimoToque.get(falha.chave) !== falha) return;
    this._falhasRegistradas.update((n) => n + 1);
    this.falhas.update((lista) => {
      const sem =
        falha.anotacao !== undefined
          ? lista.filter((f) => f.anotacao !== falha.anotacao)
          : falha.chave !== undefined
            ? lista.filter((f) => f !== falha && f.chave !== falha.chave)
            : lista.filter((f) => f !== falha);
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
