import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { Cabecalho } from '../../../ui/cabecalho';
import { Icone } from '../../../ui/icone';
import { DESTINOS_TERAPEUTA } from '../../../ui/menu-principal';
import { resumoBackup } from '../backup/textos';
import { BloquearAgora, BotaoBloquear } from '../botao-bloquear';
import { resumoBloqueio } from './textos';

/** Ajustes do modo. Por enquanto só Segurança; "Você" e "Este aparelho" são da #54. */
@Component({
  selector: 'cd-ajustes-terapeuta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotaoBloquear, Cabecalho, Icone, RouterLink],
  styles: `
    section {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    button.cd-lista__item {
      width: 100%;
      border: 0;
      background: transparent;
      text-align: left;
    }
    .cd-lista > * + * {
      border-top: 1px solid var(--cd-divisor);
    }
  `,
  template: `
    <main class="cd-tela">
      <cd-cabecalho titulo="Ajustes" selo="Modo terapeuta" [menu]="true" [destinosMenu]="destinos">
        <cd-botao-bloquear cdAcoes />
      </cd-cabecalho>

      <div class="cd-conteudo">
        <section aria-labelledby="sec-seguranca">
          <h2 id="sec-seguranca" class="cd-rotulo-secao">Segurança</h2>
          <div class="cd-lista">
            <button type="button" class="cd-lista__item" (click)="bloqueador.bloquear()">
              <span class="cd-lista__texto"><span class="cd-lista__titulo">Bloquear agora</span></span>
              <cd-icone nome="avancar" [tamanho]="18" />
            </button>
            <a class="cd-lista__item" routerLink="/terapeuta/ajustes/bloqueio">
              <span class="cd-lista__texto">
                <span class="cd-lista__titulo">Bloqueio automático</span>
                <span class="cd-lista__detalhe">{{ resumo() }}</span>
              </span>
              <cd-icone nome="avancar" [tamanho]="18" />
            </a>
            <a class="cd-lista__item" routerLink="/terapeuta/ajustes/trocar-pin">
              <span class="cd-lista__texto"><span class="cd-lista__titulo">Trocar PIN</span></span>
              <cd-icone nome="avancar" [tamanho]="18" />
            </a>
            <a class="cd-lista__item" routerLink="/terapeuta/ajustes/backup">
              <span class="cd-lista__texto">
                <span class="cd-lista__titulo">Backup cifrado</span>
                <span class="cd-lista__detalhe">{{ backup() }}</span>
              </span>
              <cd-icone nome="avancar" [tamanho]="18" />
            </a>
          </div>
        </section>
      </div>
    </main>
  `,
})
export class AjustesTerapeutaPagina {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly store = inject(TerapeutaStore);
  protected readonly destinos = DESTINOS_TERAPEUTA;
  protected readonly backup = computed(() => resumoBackup(this.store.perfil()?.ultimoBackupEm));
  protected readonly bloqueador = inject(BloquearAgora);
  protected readonly resumo = computed(() => resumoBloqueio(this.sessao.bloqueio()));
}
