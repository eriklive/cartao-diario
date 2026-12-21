import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { Icone, type NomeIcone } from './icone';

/** A aba casa com a URL: a rota exata ou, sem `exata`, qualquer subrota dos prefixos. */
export function abaCasa(aba: { prefixos: readonly string[]; exata: boolean }, url: string): boolean {
  const caminho = url.split(/[?#]/)[0];
  return aba.prefixos.some((p) => caminho === p || (!aba.exata && caminho.startsWith(`${p}/`)));
}

export interface Aba {
  rota: string;
  rotulo: string;
  icone: NomeIcone;
  exata: boolean;
  /** Rotas em que a aba fica ativa (o Histórico vive sob a aba Semana). */
  prefixos: readonly string[];
}

/** As 4 abas do diário (padrão da nav). */
export const ABAS_DIARIO: readonly Aba[] = [
  { rota: '/hoje', rotulo: 'Hoje', icone: 'hoje', exata: true, prefixos: ['/hoje'] },
  { rota: '/semana', rotulo: 'Semana', icone: 'semana', exata: false, prefixos: ['/semana', '/historico'] },
  { rota: '/exportar', rotulo: 'Exportar', icone: 'exportar', exata: true, prefixos: ['/exportar'] },
  { rota: '/ajustes', rotulo: 'Ajustes', icone: 'ajustes', exata: false, prefixos: ['/ajustes'] },
];

@Component({
  selector: 'cd-nav-inferior',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icone],
  styles: `
    nav {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 20;
      background: var(--cd-superficie);
      border-top: 1px solid var(--cd-borda);
      padding-bottom: var(--cd-seguro-baixo);
    }
    ul {
      list-style: none;
      margin: 0 auto;
      padding: 0;
      max-width: var(--cd-largura-max);
      height: var(--cd-altura-nav);
      display: grid;
      grid-template-columns: repeat(var(--cd-nav-colunas, 4), minmax(0, 1fr));
    }
    a {
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      font-size: 12px;
      color: var(--cd-texto-suave);
      text-decoration: none;
    }
    a.ativo {
      color: var(--cd-primaria);
      font-weight: 700;
    }
  `,
  template: `
    <nav aria-label="Principal">
      <ul [style.--cd-nav-colunas]="abas().length">
        @for (aba of abas(); track aba.rota) {
          <li>
            <a
              [routerLink]="aba.rota"
              [class.ativo]="aba === ativa()"
              [attr.aria-current]="aba === ativa() ? 'page' : null"
            >
              <cd-icone [nome]="aba.icone" />
              {{ aba.rotulo }}
            </a>
          </li>
        }
      </ul>
    </nav>
  `,
})
export class NavInferior {
  private readonly router = inject(Router);

  readonly abas = input<readonly Aba[]>(ABAS_DIARIO);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly ativa = computed(() => this.abas().find((a) => abaCasa(a, this.url())));
}
