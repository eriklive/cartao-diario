import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { NavigationSkipped, Router, Scroll } from '@angular/router';

/** Classe no `<html>` que prende a rolagem do fundo enquanto houver folha aberta. */
export const CLASSE_ROLAGEM_TRAVADA = 'cd-rolagem-travada';

/** Marca, no `history.state`, a entrada empilhada pela folha aberta. */
const MARCA_HISTORICO = 'cdFolha';

/** Folhas abertas agora (a trava de rolagem só sai quando a última fecha). */
let folhasAbertas = 0;

/**
 * Folha que sobe do rodapé, sobre `<dialog>` nativo (foco preso, Esc fecha).
 *
 * - O voltar do sistema fecha a folha sem sair da página: ao abrir, ela empilha
 *   uma entrada no histórico com a mesma URL e escuta `popstate`. Ao fechar por
 *   outro meio, consome essa entrada com um `history.back()`.
 * - Tocar fora (no fundo escurecido) fecha.
 * - Rola por dentro (até 85% da tela) e prende a rolagem do fundo.
 * - Slot opcional `[cdFolhaRodape]`, fixo fora da área que rola.
 * - Ao fechar, devolve o foco a quem estava focado ao abrir ou, se ele saiu do
 *   documento, ao elemento indicado por `devolverFocoA`.
 * - A rolagem da página não muda: o `popstate` da entrada da folha vira, no
 *   Router, uma navegação ignorada para a mesma URL, que rola para o topo
 *   (`scrollPositionRestoration: 'top'`); a folha devolve a rolagem de antes.
 *
 * Quem decide fechar é o pai, pelo input `aberta`: a folha só emite `fechar`.
 */
@Component({
  selector: 'cd-folha',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Só ponteiro: pelo teclado, Esc já fecha.
  host: { '(click)': 'aoClicar($event)' },
  styles: `
    dialog {
      width: 100%;
      max-width: var(--cd-largura-max);
      max-height: 85vh;
      max-height: 85dvh;
      margin: auto auto 0;
      border: 0;
      border-radius: 24px 24px 0 0;
      padding: 0;
      background: var(--cd-superficie);
      color: var(--cd-texto);
      overflow: hidden;
    }
    dialog[open] {
      display: flex;
      flex-direction: column;
      animation: cd-folha-subir 180ms ease-out;
    }
    dialog::backdrop {
      background: rgba(26, 34, 48, 0.45);
    }
    .corpo {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 20px 20px calc(24px + var(--cd-seguro-baixo));
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .rodape {
      flex-shrink: 0;
      padding: 12px 20px calc(16px + var(--cd-seguro-baixo));
      border-top: 1px solid var(--cd-divisor);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .rodape:empty {
      display: none;
    }
    .corpo:has(+ .rodape:not(:empty)) {
      padding-bottom: 16px;
    }
    @keyframes cd-folha-subir {
      from {
        transform: translateY(24px);
        opacity: 0;
      }
      to {
        transform: none;
        opacity: 1;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      dialog[open] {
        animation: none;
      }
    }
  `,
  template: `
    <dialog #dialogo [attr.aria-labelledby]="rotuladoPor()" (cancel)="aoCancelar($event)" (close)="aoFecharSozinho()">
      <div class="corpo"><ng-content /></div>
      <div class="rodape"><ng-content select="[cdFolhaRodape]" /></div>
    </dialog>
  `,
})
export class Folha {
  readonly aberta = input(false);
  readonly rotuladoPor = input<string>();
  /** Substituto para o foco ao fechar, se o elemento que abriu a folha saiu do documento. */
  readonly devolverFocoA = input<() => HTMLElement | null>();
  readonly fechar = output<void>();

  private readonly documento = inject(DOCUMENT);
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  /** A entrada da folha está no histórico (empilhada e ainda não consumida). */
  private entradaNoHistorico = false;
  /** O próximo `popstate` é o do nosso `history.back()` e deve ser ignorado. */
  private ignorarPopstate = false;
  private focoAoAbrir: Element | null = null;
  private travada = false;
  private readonly router = inject(Router, { optional: true });
  /** Rolagem da página ao abrir, devolvida depois do `popstate` da folha. */
  private rolagemAoAbrir: [number, number] | null = null;
  private pararDeProteger: (() => void) | null = null;

  private readonly aoPopstate = (): void => {
    if (this.ignorarPopstate) {
      this.ignorarPopstate = false;
      return;
    }
    if (this.entradaNoHistorico && !this.historico?.state?.[MARCA_HISTORICO]) {
      this.entradaNoHistorico = false;
      this.protegerRolagem();
      this.fechar.emit();
    }
  };

  constructor() {
    effect(() => {
      const aberta = this.aberta();
      const el = this.dialogo().nativeElement;
      untracked(() => {
        if (aberta && !el.open) this.abrir(el);
        if (!aberta && el.open) this.fecharDialogo(el);
      });
    });

    this.janela?.addEventListener('popstate', this.aoPopstate);
    inject(DestroyRef).onDestroy(() => {
      // Destruída aberta (ex.: navegação): não mexe no histórico.
      this.janela?.removeEventListener('popstate', this.aoPopstate);
      this.destravarRolagem();
      this.pararDeProteger?.();
    });
  }

  /** Esc ou voltar com `CloseWatcher`: o pai fecha pelo input, e o fechamento consome a entrada. */
  aoCancelar(evento: Event): void {
    evento.preventDefault();
    this.fechar.emit();
  }

  /**
   * O navegador fechou o `<dialog>` sem `cancel` (Chrome com `CloseWatcher`
   * sem ativação recente). Se o pai ainda o tem como aberto, limpa a trava de
   * rolagem e a entrada do histórico e avisa o pai, para não ficar dessincronizado.
   * Quando quem fechou foi a própria folha, `aberta` já é `false` e nada acontece.
   */
  aoFecharSozinho(): void {
    if (!this.aberta()) return;
    this.depoisDeFechar();
    this.fechar.emit();
  }

  /** Toque no fundo escurecido: o alvo é o próprio `<dialog>`, fora do retângulo dele. */
  aoClicar(evento: MouseEvent): void {
    const el = this.dialogo().nativeElement;
    if (evento.target !== el) return;
    const r = el.getBoundingClientRect();
    const dentro =
      evento.clientX >= r.left && evento.clientX <= r.right && evento.clientY >= r.top && evento.clientY <= r.bottom;
    if (!dentro) this.fechar.emit();
  }

  private get janela(): Window | null {
    return this.documento.defaultView;
  }

  private get historico(): History | undefined {
    return this.janela?.history;
  }

  private abrir(el: HTMLDialogElement): void {
    this.focoAoAbrir = this.documento.activeElement;
    const janela = this.janela;
    this.rolagemAoAbrir = janela ? [janela.scrollX, janela.scrollY] : null;
    el.showModal();
    this.travarRolagem();
    const historico = this.historico;
    if (historico) {
      historico.pushState({ ...(historico.state ?? {}), [MARCA_HISTORICO]: true }, '');
      this.entradaNoHistorico = true;
    }
  }

  private fecharDialogo(el: HTMLDialogElement): void {
    el.close();
    this.depoisDeFechar();
  }

  /** Destrava a rolagem, consome a entrada do histórico e devolve o foco. */
  private depoisDeFechar(): void {
    this.destravarRolagem();
    if (this.entradaNoHistorico && this.historico?.state?.[MARCA_HISTORICO]) {
      this.ignorarPopstate = true;
      this.protegerRolagem();
      this.historico.back();
    }
    this.entradaNoHistorico = false;
    this.devolverFoco();
  }

  /**
   * Depois do `popstate` da entrada da folha, o Router rola para o topo (mesma
   * URL, navegação ignorada). Devolve a rolagem de quando a folha abriu, só
   * nesse caso; uma navegação de verdade segue as regras do Router.
   */
  private protegerRolagem(): void {
    const rolagem = this.rolagemAoAbrir;
    const router = this.router;
    if (!rolagem || !router) return;
    this.pararDeProteger?.();
    const inscricao = router.events.subscribe((e) => {
      if (!(e instanceof Scroll)) return;
      parar();
      // O Router repassa o evento antes de rolar para o topo: devolve logo depois.
      if (e.routerEvent instanceof NavigationSkipped) {
        queueMicrotask(() => this.janela?.scrollTo({ left: rolagem[0], top: rolagem[1], behavior: 'instant' }));
      }
    });
    // Sem o evento do Router logo depois, desiste (nada a corrigir).
    const limite = setTimeout(() => parar(), 1000);
    const parar = () => {
      inscricao.unsubscribe();
      clearTimeout(limite);
      if (this.pararDeProteger === parar) this.pararDeProteger = null;
    };
    this.pararDeProteger = parar;
  }

  private devolverFoco(): void {
    const anterior = this.focoAoAbrir;
    this.focoAoAbrir = null;
    const alvo = anterior?.isConnected ? anterior : this.devolverFocoA()?.();
    if (alvo instanceof HTMLElement) alvo.focus();
  }

  private travarRolagem(): void {
    if (this.travada) return;
    this.travada = true;
    folhasAbertas++;
    this.documento.documentElement.classList.add(CLASSE_ROLAGEM_TRAVADA);
  }

  private destravarRolagem(): void {
    if (!this.travada) return;
    this.travada = false;
    folhasAbertas = Math.max(0, folhasAbertas - 1);
    if (!folhasAbertas) this.documento.documentElement.classList.remove(CLASSE_ROLAGEM_TRAVADA);
  }
}
