import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { iniciais } from '@cartao/shared/domain';

/** Iniciais do paciente num círculo, numa cor só. Decorativo: o nome vem ao lado. */
@Component({
  selector: 'cd-iniciais-paciente',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  styles: `
    :host {
      width: 40px;
      height: 40px;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      background: var(--cd-primaria-suave);
      color: var(--cd-primaria);
      font-size: 14px;
      font-weight: 700;
    }
  `,
  template: '{{ letras() }}',
})
export class IniciaisPaciente {
  readonly nome = input.required<string>();
  protected readonly letras = computed(() => iniciais(this.nome()));
}
