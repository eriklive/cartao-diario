import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, untracked } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { BloqueioAutomatico } from '../../core/terapeuta/bloqueio-automatico';
import { ROTA_DESBLOQUEAR, ROTA_INICIO_MODO, voltaValida } from '../../core/terapeuta/guardas-terapeuta';
import { SessaoTerapeuta } from '../../core/terapeuta/sessao-terapeuta';

/**
 * Moldura das telas do modo com dados: liga o bloqueio automático; se bloquear
 * (ou o modo sumir) com uma aberta, sai dela na hora; sair do modo para o
 * diário bloqueia (RN15).
 */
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
    const bloqueio = inject(BloqueioAutomatico);
    bloqueio.iniciar();
    inject(DestroyRef).onDestroy(() => {
      bloqueio.parar();
      const destino = this.router.currentNavigation()?.finalUrl?.toString();
      if (destino && !destino.startsWith(ROTA_INICIO_MODO) && this.sessao.estado() === 'desbloqueado') {
        this.sessao.bloquear('diario');
      }
    });
    effect(() => {
      const estado = this.sessao.estado();
      if (estado === 'desbloqueado') return;
      // Quem bloqueou pode já estar indo para outro lugar (ex.: o diário): espera a navegação acabar.
      // Se esta tela ainda existir depois dela, sai.
      if (this.router.currentNavigation()) return;
      untracked(() => {
        if (estado === 'inexistente') {
          void this.router.navigateByUrl('/hoje', { replaceUrl: true });
          return;
        }
        const volta = voltaValida(this.router.url);
        void this.router.navigate([ROTA_DESBLOQUEAR], {
          queryParams: volta === ROTA_INICIO_MODO ? {} : { volta },
          replaceUrl: true,
        });
      });
    });
  }
}
