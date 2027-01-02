import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Instalacao } from '../../../core/plataforma/instalacao';
import { Relogio } from '../../../core/relogio';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { Cabecalho } from '../../../ui/cabecalho';
import { ConviteInstalar } from '../../../ui/convite-instalar';
import { Icone } from '../../../ui/icone';
import { DESTINOS_TERAPEUTA } from '../../../ui/menu-principal';
import { BotaoBloquear } from '../botao-bloquear';
import { quandoFoiOBackup } from './textos';

/** Backup cifrado do modo: o que é e quando foi o último. "Restaurar backup" entra com a restauração. */
@Component({
  selector: 'cd-backup-terapeuta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotaoBloquear, Cabecalho, ConviteInstalar, Icone, RouterLink],
  template: `
    <main class="cd-tela">
      <cd-cabecalho
        titulo="Backup cifrado"
        selo="Modo terapeuta"
        voltarPara="/terapeuta/ajustes"
        [menu]="true"
        [destinosMenu]="destinos"
      >
        <cd-botao-bloquear cdAcoes />
      </cd-cabecalho>

      <div class="cd-conteudo">
        <div class="cd-cartao">
          <p>
            Os dados dos pacientes ficam só neste celular. O backup é um arquivo cifrado com uma senha sua, para trocar
            de aparelho ou recuperar se esquecer o PIN.
          </p>
          <div class="cd-ajuda">
            <p>Último backup: {{ ultimo() }}</p>
            <p>Mudanças desde então: {{ mudou() ? 'sim' : 'não' }}</p>
          </div>
          <a class="cd-botao cd-botao--primario" routerLink="/terapeuta/ajustes/backup/fazer">
            <cd-icone nome="baixar" [tamanho]="20" />
            Fazer backup cifrado
          </a>
        </div>
        <p class="cd-ajuda">O backup do seu diário pessoal não leva os dados do modo terapeuta.</p>
        @if (!instalacao.instalado() && instalacao.convidar()) {
          @if (instalacao.ehIos) {
            <p class="cd-ajuda">No iPhone, instale o app: o Safari pode apagar os dados de sites não instalados.</p>
          }
          <cd-convite-instalar [dispensavel]="false" />
        }
      </div>
    </main>
  `,
})
export class BackupTerapeutaPagina {
  private readonly store = inject(TerapeutaStore);
  private readonly relogio = inject(Relogio);
  protected readonly instalacao = inject(Instalacao);
  protected readonly destinos = DESTINOS_TERAPEUTA;

  protected readonly ultimo = computed(() =>
    quandoFoiOBackup(this.store.perfil()?.ultimoBackupEm, this.relogio.hoje()),
  );
  protected readonly mudou = computed(() => {
    const perfil = this.store.perfil();
    if (!perfil?.ultimoBackupEm) return true;
    return Date.parse(perfil.ultimaMudancaEm) > Date.parse(perfil.ultimoBackupEm);
  });
}
