import { DOCUMENT } from '@angular/common';
import { EnvironmentInjector, Injectable, afterNextRender, inject } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationSkipped, Router } from '@angular/router';
import { filter, take, type Subscription } from 'rxjs';

/**
 * Leva o foco ao título (`main h1`) da tela que acabou de abrir.
 *
 * Fica na raiz porque quem pede (ex.: o menu) é destruído junto com a página
 * antiga na própria navegação.
 */
@Injectable({ providedIn: 'root' })
export class FocoDaTela {
  private readonly router = inject(Router);
  private readonly injector = inject(EnvironmentInjector);
  private readonly documento = inject(DOCUMENT);
  private espera: Subscription | null = null;

  /** Espera a próxima navegação terminar e, depois de desenhar a tela nova, foca o `h1` dela. */
  focarTituloAoChegar(): void {
    this.espera?.unsubscribe();
    this.espera = this.router.events
      .pipe(
        filter(
          (e) =>
            e instanceof NavigationEnd ||
            e instanceof NavigationCancel ||
            e instanceof NavigationError ||
            e instanceof NavigationSkipped,
        ),
        take(1),
      )
      .subscribe((e) => {
        this.espera = null;
        if (!(e instanceof NavigationEnd)) return;
        afterNextRender(() => this.documento.querySelector<HTMLElement>('main h1')?.focus(), {
          injector: this.injector,
        });
      });
  }
}
