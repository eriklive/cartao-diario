import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterOutlet } from '@angular/router';
import { map } from 'rxjs';
import { ABAS_DIARIO, type Aba, NavInferior } from './nav-inferior';

/** Telas principais: conteúdo + navegação inferior. As abas vêm de `data: { abas }` da rota ou são as do diário. */
@Component({
  selector: 'cd-layout-abas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, NavInferior],
  template: `
    <router-outlet />
    <cd-nav-inferior [abas]="abas()" />
  `,
})
export class LayoutAbas {
  protected readonly abas = toSignal(
    inject(ActivatedRoute).data.pipe(map((d) => (d['abas'] as readonly Aba[] | undefined) ?? ABAS_DIARIO)),
    { initialValue: ABAS_DIARIO },
  );
}
