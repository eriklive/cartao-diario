import { ChangeDetectionStrategy, Component, Injectable, inject } from '@angular/core';
import { SessaoTerapeuta } from '../../core/terapeuta/sessao-terapeuta';
import { Avisos } from '../../ui/avisos';
import { Icone } from '../../ui/icone';

export const TEXTO_MODO_BLOQUEADO = 'Modo bloqueado.';

/** "Bloquear agora" (RN14): bloqueia (em todas as abas) e anuncia. */
@Injectable({ providedIn: 'root' })
export class BloquearAgora {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly avisos = inject(Avisos);

  bloquear(): void {
    this.sessao.bloquear('manual');
    this.avisos.info(TEXTO_MODO_BLOQUEADO);
  }
}

/** Cadeado do cabeçalho, para a área `[cdAcoes]`. */
@Component({
  selector: 'cd-botao-bloquear',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone],
  template: `
    <button type="button" class="cd-botao-icone" aria-label="Bloquear agora" (click)="bloqueador.bloquear()">
      <cd-icone nome="cadeado" [tamanho]="22" />
    </button>
  `,
})
export class BotaoBloquear {
  protected readonly bloqueador = inject(BloquearAgora);
}
