import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Instalacao } from '../../../core/plataforma/instalacao';
import { Relogio } from '../../../core/relogio';
import { ArquivoParaRestaurar, TAMANHO_MAXIMO_BACKUP_TERAPEUTA } from '../../../core/terapeuta/restauracao';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { Avisos } from '../../../ui/avisos';
import { Cabecalho } from '../../../ui/cabecalho';
import { ConviteInstalar } from '../../../ui/convite-instalar';
import { Icone } from '../../../ui/icone';
import { DESTINOS_TERAPEUTA } from '../../../ui/menu-principal';
import { BotaoBloquear } from '../botao-bloquear';
import { TEXTO_NAO_E_BACKUP_TERAPEUTA } from '@cartao/shared/domain';
import { TEXTO_ARQUIVO_NAO_LIDO } from '../restaurar/textos';
import { quandoFoiOBackup } from './textos';

/** Backup cifrado do modo: o que é, quando foi o último e o restaurar, que abre direto o seletor de arquivo. */
@Component({
  selector: 'cd-backup-terapeuta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotaoBloquear, Cabecalho, ConviteInstalar, Icone, RouterLink],
  styles: `
    label.cd-botao:focus-within {
      outline: 2px solid var(--cd-primaria);
      outline-offset: 2px;
    }
  `,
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
          <label class="cd-botao">
            <cd-icone nome="enviar" [tamanho]="20" />
            Restaurar backup
            <input type="file" class="cd-visualmente-oculto" (change)="restaurar($event)" />
          </label>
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
  private readonly escolhido = inject(ArquivoParaRestaurar);
  private readonly router = inject(Router);
  private readonly avisos = inject(Avisos);

  protected readonly ultimo = computed(() =>
    quandoFoiOBackup(this.store.perfil()?.ultimoBackupEm, this.relogio.hoje()),
  );
  protected readonly mudou = computed(() => {
    const perfil = this.store.perfil();
    if (!perfil?.ultimoBackupEm) return true;
    return Date.parse(perfil.ultimaMudancaEm) > Date.parse(perfil.ultimoBackupEm);
  });

  protected async restaurar(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = '';
    if (!arquivo) return;
    if (arquivo.size > TAMANHO_MAXIMO_BACKUP_TERAPEUTA) {
      this.avisos.erro(TEXTO_NAO_E_BACKUP_TERAPEUTA);
      return;
    }
    let texto: string;
    try {
      texto = await arquivo.text();
    } catch {
      this.avisos.erro(TEXTO_ARQUIVO_NAO_LIDO);
      return;
    }
    this.escolhido.guardar({ nome: arquivo.name, texto });
    await this.router.navigateByUrl('/terapeuta/restaurar');
  }
}
