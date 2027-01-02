import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SessaoTerapeuta } from '../../core/terapeuta/sessao-terapeuta';
import { Avisos } from '../../ui/avisos';
import { Icone } from '../../ui/icone';

export const TEXTO_MODO_BLOQUEADO = 'Modo bloqueado.';

/** Cadeado "Bloquear agora" (RN14), para a área `[cdAcoes]` do cabeçalho. */
@Component({
  selector: 'cd-botao-bloquear',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone],
  template: `
    <button type="button" class="cd-botao-icone" aria-label="Bloquear agora" (click)="bloquear()">
      <cd-icone nome="cadeado" [tamanho]="22" />
    </button>
  `,
})
export class BotaoBloquear {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly avisos = inject(Avisos);

  bloquear(): void {
    this.sessao.bloquear('manual');
    this.avisos.info(TEXTO_MODO_BLOQUEADO);
  }
}
