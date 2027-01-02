import { ChangeDetectionStrategy, Component, effect, inject, untracked } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { ROTA_DESBLOQUEAR, voltaValida } from '../../core/terapeuta/guardas-terapeuta';
import { SessaoTerapeuta } from '../../core/terapeuta/sessao-terapeuta';

/** Moldura das telas do modo com dados: se bloquear (ou o modo sumir) com uma aberta, sai dela na hora. */
@Component({
  selector: 'cd-layout-terapeuta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet],
  template: '<router-outlet />',
})
export class LayoutTerapeuta {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly router = inject(Router);

  constructor() {
    effect(() => {
      const estado = this.sessao.estado();
      if (estado === 'desbloqueado') return;
      untracked(() => {
        // Quem bloqueou já está indo para outro lugar (ex.: o diário).
        if (this.router.getCurrentNavigation()) return;
        if (estado === 'inexistente') {
          void this.router.navigateByUrl('/hoje', { replaceUrl: true });
          return;
        }
        const volta = voltaValida(this.router.url);
        void this.router.navigate([ROTA_DESBLOQUEAR], {
          queryParams: volta === '/terapeuta' ? {} : { volta },
          replaceUrl: true,
        });
      });
    });
  }
}
