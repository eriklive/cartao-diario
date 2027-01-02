import { DOCUMENT, Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Icone } from './icone';
import { DESTINOS_MENU, type DestinoMenu, MenuPrincipal } from './menu-principal';

/**
 * Título da tela com voltar opcional. Conteúdo projetado vira o subtítulo;
 * conteúdo com o atributo `cdAcoes` vai para a direita (botões `cd-botao-icone`).
 *
 * - `selo`: texto do selo discreto acima do título (ex.: "Modo terapeuta").
 * - `menu`: botão de menu à direita, depois das ações; `destinosMenu` troca os itens.
 * - `voltarPara`: destino fixo do voltar.
 * - `voltarNoHistorico`: o voltar volta no histórico quando a pessoa veio de
 *   outra tela do app; aberta por link direto, vai para `voltarPara` (ou `/hoje`).
 * - `menu`: botão de menu principal à direita (telas principais).
 */
@Component({
  selector: 'cd-cabecalho',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icone, MenuPrincipal],
  styles: `
    header {
      padding: 20px var(--cd-margem) 4px;
      display: flex;
      align-items: flex-start;
      gap: 6px;
    }
    .voltar {
      margin: -6px 0 0 -10px;
      color: var(--cd-texto);
    }
    .textos {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      flex: 1;
    }
    .selo {
      align-self: flex-start;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--cd-primaria-suave);
      color: var(--cd-primaria);
      font-size: 13px;
      font-weight: 600;
    }
    .acoes {
      display: flex;
      align-items: flex-start;
      gap: 4px;
      margin-top: -6px;
    }
    .acoes:empty {
      display: none;
    }
    h1:focus {
      outline-offset: 4px;
    }
    .menu {
      margin-top: -6px;
    }
  `,
  template: `
    <header>
      @if (voltarNoHistorico()) {
        <button type="button" class="cd-botao-icone voltar" [attr.aria-label]="rotuloVoltar()" (click)="voltar()">
          <cd-icone nome="voltar" [tamanho]="22" />
        </button>
      } @else if (voltarPara(); as destino) {
        <a class="cd-botao-icone voltar" [routerLink]="destino" [attr.aria-label]="rotuloVoltar()">
          <cd-icone nome="voltar" [tamanho]="22" />
        </a>
      }
      <div class="textos">
        @if (selo(); as texto) {
          <span class="selo"><cd-icone nome="cadeado" [tamanho]="14" aria-hidden="true" />{{ texto }}</span>
        }
        <h1 class="cd-titulo-tela" tabindex="-1">{{ titulo() }}</h1>
        <div class="cd-subtitulo"><ng-content /></div>
      </div>
      <div class="acoes"><ng-content select="[cdAcoes]" /></div>
      @if (menu()) {
        <cd-menu-principal class="menu" [destinos]="destinosMenu()" />
      }
    </header>
  `,
})
export class Cabecalho {
  readonly titulo = input.required<string>();
  readonly voltarPara = input<string | null>(null);
  readonly rotuloVoltar = input('Voltar');
  readonly voltarNoHistorico = input(false);
  readonly selo = input<string | null>(null);
  readonly menu = input(false);
  /** Destinos do menu: os do diário por padrão; o modo terapeuta passa os seus. */
  readonly destinosMenu = input<readonly DestinoMenu[]>(DESTINOS_MENU);

  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly documento = inject(DOCUMENT);

  /** Veio de dentro do app (o Router numera as navegações a partir de 1): volta; senão, vai ao destino padrão. */
  voltar(): void {
    const estado = this.documento.defaultView?.history.state as { navigationId?: number } | null;
    if ((estado?.navigationId ?? 0) > 1) this.location.back();
    // Link direto: substitui a entrada, para o voltar do sistema não trazer a pessoa de volta para cá.
    else void this.router.navigateByUrl(this.voltarPara() ?? '/hoje', { replaceUrl: true });
  }
}
