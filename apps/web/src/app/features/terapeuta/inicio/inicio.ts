import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { Cabecalho } from '../../../ui/cabecalho';
import { DESTINOS_TERAPEUTA } from '../../../ui/menu-principal';
import { BotaoBloquear } from '../botao-bloquear';
import { LembreteBackupTerapeuta } from './lembrete-backup-terapeuta';

@Component({
  selector: 'cd-inicio-terapeuta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotaoBloquear, Cabecalho, LembreteBackupTerapeuta],
  template: `
    <main class="cd-tela">
      <cd-cabecalho [titulo]="titulo()" selo="Modo terapeuta" [menu]="true" [destinosMenu]="destinos">
        <cd-botao-bloquear cdAcoes />
      </cd-cabecalho>

      <div class="cd-conteudo">
        <cd-lembrete-backup-terapeuta />
      </div>
    </main>
  `,
})
export class InicioTerapeutaPagina {
  private readonly store = inject(TerapeutaStore);

  protected readonly destinos = DESTINOS_TERAPEUTA;
  protected readonly titulo = computed(() => {
    const nome = this.store.perfil()?.nome;
    return nome ? `Olá, ${nome}` : 'Olá';
  });
}
