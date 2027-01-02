import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Icone } from './icone';

/**
 * Cobre a tela quando a pessoa sai do app com o modo terapeuta aberto, para os
 * dados não aparecerem na miniatura do seletor de apps. Fica sempre no DOM e
 * aparece pela classe `cd-capa-ativa` no `<html>`, sem esperar o Angular.
 */
@Component({
  selector: 'cd-capa-privacidade',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone],
  host: { 'aria-hidden': 'true' },
  styles: `
    :host {
      display: none;
      position: fixed;
      inset: 0;
      z-index: 100;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      background: var(--cd-fundo);
      color: var(--cd-primaria);
      font-family: var(--cd-fonte-titulo);
      font-size: 20px;
      font-weight: 700;
    }
    :host-context(html.cd-capa-ativa) {
      display: flex;
    }
  `,
  template: `
    <cd-icone nome="cadeado" [tamanho]="40" />
    <span>Cartão Diário</span>
  `,
})
export class CapaPrivacidade {}
