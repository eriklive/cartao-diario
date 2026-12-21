import { DOCUMENT, Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Icone } from './icone';
import { MenuPrincipal } from './menu-principal';

/**
 * Título da tela com voltar opcional. Conteúdo projetado vira o subtítulo.
 *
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
        <h1 class="cd-titulo-tela" tabindex="-1">{{ titulo() }}</h1>
        <div class="cd-subtitulo"><ng-content /></div>
      </div>
      @if (menu()) {
        <cd-menu-principal class="menu" />
      }
    </header>
  `,
})
export class Cabecalho {
  readonly titulo = input.required<string>();
  readonly voltarPara = input<string | null>(null);
  readonly rotuloVoltar = input('Voltar');
  readonly voltarNoHistorico = input(false);
  readonly menu = input(false);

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
