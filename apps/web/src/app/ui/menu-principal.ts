import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { FocoDaTela } from '../core/foco-da-tela';
import { Folha } from './folha';
import { Icone, type NomeIcone } from './icone';

export interface DestinoMenu {
  rota: string;
  rotulo: string;
  icone: NomeIcone;
  /** Só a rota exata; sem `exata`, as subrotas também (ex.: `/semana/<data>`). */
  exata: boolean;
}

/** Destinos do menu principal, na ordem em que aparecem. */
export const DESTINOS_MENU: readonly DestinoMenu[] = [
  { rota: '/hoje', rotulo: 'Início', icone: 'hoje', exata: true },
  { rota: '/semana', rotulo: 'Semana', icone: 'semana', exata: false },
  { rota: '/historico', rotulo: 'Histórico', icone: 'historico', exata: true },
  { rota: '/habilidades', rotulo: 'Guia de habilidades', icone: 'lista', exata: true },
  { rota: '/exportar', rotulo: 'Exportar', icone: 'exportar', exata: true },
  { rota: '/ajustes', rotulo: 'Ajustes', icone: 'ajustes', exata: true },
];

/**
 * Destinos do menu no modo terapeuta. "Sessões" entra com #57: sem item que
 * leve a tela que ainda não existe.
 */
export const DESTINOS_TERAPEUTA: readonly DestinoMenu[] = [
  { rota: '/terapeuta', rotulo: 'Início', icone: 'hoje', exata: true },
  { rota: '/terapeuta/pacientes', rotulo: 'Pacientes', icone: 'pessoas', exata: false },
  { rota: '/terapeuta/ajustes', rotulo: 'Ajustes', icone: 'ajustes', exata: false },
];

/** O destino do menu que corresponde à URL (sem `?` e `#`), se houver. */
export function destinoAtual(url: string, destinos: readonly DestinoMenu[] = DESTINOS_MENU): DestinoMenu | undefined {
  const caminho = url.split(/[?#]/)[0];
  return destinos.find((d) => caminho === d.rota || (!d.exata && caminho.startsWith(`${d.rota}/`)));
}

let seq = 0;

/**
 * Botão de menu (círculo cinza translúcido, ícone opaco) que abre a folha com
 * os destinos principais.
 *
 * Escolher outra tela navega com `replaceUrl` sobre a entrada que a folha
 * empilhou no histórico, sem fechar a folha antes: o voltar do sistema leva à
 * tela anterior, sem "folha fantasma". Escolher a tela atual só fecha.
 */
@Component({
  selector: 'cd-menu-principal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Folha, Icone],
  styles: `
    :host {
      display: inline-flex;
      flex-shrink: 0;
    }
    .botao-menu {
      position: relative;
      isolation: isolate;
      color: var(--cd-texto);
    }
    /* Só o fundo é translúcido: o ícone fica opaco por cima. */
    .botao-menu::before {
      content: '';
      position: absolute;
      inset: 0;
      z-index: -1;
      border-radius: 50%;
      background: var(--cd-icone-inativo);
      opacity: 0.4;
    }
    .botao-menu[aria-expanded='true']::before {
      opacity: 0.6;
    }
    @media (forced-colors: active) {
      .botao-menu {
        border: 1px solid ButtonText;
      }
    }
    .topo {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin: -6px -10px 4px 0;
    }
    .topo h2 {
      font-family: var(--cd-fonte-titulo);
      font-size: 20px;
      font-weight: 600;
    }
    .topo h2:focus {
      outline: none;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    a {
      min-height: 52px;
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 8px 12px 8px 16px;
      border-radius: var(--cd-raio-p);
      color: var(--cd-texto);
      text-decoration: none;
      font-size: 17px;
    }
    /* A marca do item atual não é só cor: barra à esquerda e negrito. */
    a[aria-current='page'] {
      padding-left: 12px;
      border-left: 4px solid var(--cd-primaria);
      background: var(--cd-primaria-suave);
      font-weight: 700;
    }
  `,
  template: `
    <button
      type="button"
      class="cd-botao-icone botao-menu"
      aria-label="Abrir menu"
      aria-haspopup="dialog"
      [attr.aria-expanded]="aberta()"
      (click)="abrir()"
    >
      <cd-icone nome="menu" />
    </button>

    <cd-folha [aberta]="aberta()" [rotuladoPor]="idTitulo" (fechar)="fechar()">
      <div class="topo">
        <!-- O foco entra pelo título da folha (por código, em abrir()). -->
        <h2 #titulo [id]="idTitulo" tabindex="-1">Menu</h2>
        <button type="button" class="cd-botao-icone" aria-label="Fechar menu" (click)="fechar()">
          <cd-icone nome="fechar" [tamanho]="22" />
        </button>
      </div>
      <nav aria-label="Navegação principal">
        <ul>
          @for (d of destinos(); track d.rota) {
            <li>
              <a
                [attr.href]="href(d)"
                [attr.aria-current]="d === atual() ? 'page' : null"
                (click)="escolher($event, d)"
              >
                <cd-icone [nome]="d.icone" />
                <span>{{ d.rotulo }}</span>
              </a>
            </li>
          }
        </ul>
      </nav>
    </cd-folha>
  `,
})
export class MenuPrincipal {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly foco = inject(FocoDaTela);
  private readonly injector = inject(Injector);
  private readonly titulo = viewChild.required<ElementRef<HTMLElement>>('titulo');

  readonly destinos = input<readonly DestinoMenu[]>(DESTINOS_MENU);
  protected readonly idTitulo = `menu-principal-titulo-${++seq}`;
  readonly aberta = signal(false);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly atual = computed(() => destinoAtual(this.url(), this.destinos()));

  protected href(d: DestinoMenu): string {
    return this.location.prepareExternalUrl(d.rota);
  }

  /**
   * Toque duplo rápido: a folha já está aberta e nada muda. Ao abrir, o foco
   * vai para o título "Menu" depois que o `showModal()` da folha rodou.
   */
  abrir(): void {
    if (this.aberta()) return;
    this.aberta.set(true);
    afterNextRender(() => this.titulo().nativeElement.focus(), { injector: this.injector });
  }

  fechar(): void {
    this.aberta.set(false);
  }

  escolher(evento: MouseEvent, d: DestinoMenu): void {
    // Ctrl/Cmd/Shift ou botão do meio: deixa o navegador abrir em outra aba/janela.
    if (evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
    evento.preventDefault();
    if (d === this.atual()) {
      // A folha consome a própria entrada no histórico e devolve o foco ao botão.
      this.fechar();
      return;
    }
    // Sem fechar antes: o `history.back()` da folha desfaria a navegação.
    this.foco.focarTituloAoChegar();
    this.router.navigateByUrl(d.rota, { replaceUrl: true }).then(
      (ok) => {
        if (!ok) this.fechar();
      },
      () => this.fechar(),
    );
  }
}
