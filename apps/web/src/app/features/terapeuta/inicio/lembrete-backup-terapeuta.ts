import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { backupTerapeutaPendente } from '@cartao/shared/domain';
import { Relogio } from '../../../core/relogio';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { Icone } from '../../../ui/icone';

/** Cartão "Faça um backup cifrado" no Início do modo. Sem modo aberto não há perfil: não aparece. */
@Component({
  selector: 'cd-lembrete-backup-terapeuta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone, RouterLink],
  styles: `
    :host {
      display: contents;
    }
  `,
  template: `
    @if (mensagem(); as texto) {
      <section class="cd-cartao" aria-labelledby="titulo-backup-terapeuta">
        <h2 id="titulo-backup-terapeuta" class="cd-lista__titulo">Faça um backup cifrado</h2>
        <p class="cd-ajuda">{{ texto }}</p>
        <a class="cd-botao" routerLink="/terapeuta/ajustes/backup/fazer">
          <cd-icone nome="baixar" [tamanho]="20" />
          Fazer backup agora
        </a>
      </section>
    }
  `,
})
export class LembreteBackupTerapeuta {
  private readonly store = inject(TerapeutaStore);
  private readonly relogio = inject(Relogio);

  protected readonly mensagem = computed(() => {
    const perfil = this.store.perfil();
    return perfil ? backupTerapeutaPendente(perfil, this.relogio.hoje()) : null;
  });
}
