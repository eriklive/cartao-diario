import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { ArquivoParaRestaurar, type ArquivoEscolhido } from '../../../core/terapeuta/restauracao';
import { TEXTO_BACKUP_DO_MODO } from './textos';

/** No restaurar do diário: o arquivo escolhido é do modo terapeuta. */
@Component({
  selector: 'cd-aviso-backup-do-modo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    div {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
    }
  `,
  template: `
    <div class="cd-aviso" role="alert">
      <p>{{ texto }}</p>
      <button type="button" class="cd-botao cd-botao--pequeno" (click)="seguir()">Restaurar no modo terapeuta</button>
    </div>
  `,
})
export class AvisoBackupDoModo {
  readonly arquivo = input.required<ArquivoEscolhido>();
  protected readonly texto = TEXTO_BACKUP_DO_MODO;
  private readonly guardado = inject(ArquivoParaRestaurar);
  private readonly router = inject(Router);

  protected seguir(): void {
    this.guardado.guardar(this.arquivo());
    void this.router.navigateByUrl('/terapeuta/restaurar');
  }
}
