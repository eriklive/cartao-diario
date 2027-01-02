import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NOME_TERAPEUTA_MAX } from '@cartao/shared/models';
import { CartaoStore } from '../../../core/dados/cartao-store';
import { PacientesStore } from '../../../core/terapeuta/pacientes';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { Avisos } from '../../../ui/avisos';
import { Cabecalho } from '../../../ui/cabecalho';
import { Icone } from '../../../ui/icone';
import { DESTINOS_TERAPEUTA } from '../../../ui/menu-principal';
import { resumoBackup } from '../backup/textos';
import { BloquearAgora, BotaoBloquear } from '../botao-bloquear';
import { resumoBloqueio } from './textos';

/** Ajustes do modo: Você, Segurança e Este aparelho. */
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
    a.cd-lista__item.perigo {
      color: var(--cd-perigo);
    }
    form.cd-lista__item {
      flex-wrap: wrap;
    }
    form .cd-campo {
      flex: 1;
      min-width: 0;
    }
  `,
  template: `
    <main class="cd-tela">
      <cd-cabecalho titulo="Ajustes" selo="Modo terapeuta" [menu]="true" [destinosMenu]="destinos">
        <cd-botao-bloquear cdAcoes />
      </cd-cabecalho>

      <div class="cd-conteudo">
        <section aria-labelledby="sec-voce">
          <h2 id="sec-voce" class="cd-rotulo-secao">Você</h2>
          <div class="cd-lista">
            @if (editando()) {
              <form class="cd-lista__item" (submit)="salvarNome($event)">
                <label for="nome-no-inicio" class="cd-visualmente-oculto">Nome no Início</label>
                <input
                  #campo
                  id="nome-no-inicio"
                  class="cd-campo"
                  type="text"
                  autocomplete="off"
                  placeholder="Seu nome ou apelido"
                  [maxLength]="maximoNome"
                  [value]="rascunho()"
                  (input)="rascunho.set($any($event.target).value)"
                />
                <button type="submit" class="cd-botao cd-botao--primario cd-botao--pequeno">Salvar</button>
              </form>
            } @else {
              <div class="cd-lista__item">
                <span class="cd-lista__texto">
                  <span class="cd-lista__titulo">Nome no Início</span>
                  <span class="cd-lista__detalhe">{{ nome() || 'não definido' }}</span>
                </span>
                <button type="button" class="cd-botao cd-botao--texto" (click)="editar()">
                  {{ nome() ? 'Alterar' : 'Definir' }}
                </button>
              </div>
            }
          </div>
        </section>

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

        <section aria-labelledby="sec-aparelho">
          <h2 id="sec-aparelho" class="cd-rotulo-secao">Este aparelho</h2>
          <div class="cd-lista">
            @if (temDiario()) {
              <a class="cd-lista__item" routerLink="/hoje">
                <span class="cd-lista__texto"><span class="cd-lista__titulo">Ir para meu diário</span></span>
                <cd-icone nome="avancar" [tamanho]="18" />
              </a>
            } @else {
              <a class="cd-lista__item" routerLink="/boas-vindas">
                <span class="cd-lista__texto"><span class="cd-lista__titulo">Começar meu diário pessoal</span></span>
                <cd-icone nome="avancar" [tamanho]="18" />
              </a>
            }
            <a class="cd-lista__item" routerLink="/terapeuta/sobre">
              <span class="cd-lista__texto"><span class="cd-lista__titulo">Sobre o modo terapeuta</span></span>
              <cd-icone nome="avancar" [tamanho]="18" />
            </a>
            <a class="cd-lista__item perigo" routerLink="/terapeuta/ajustes/desativar">
              <span class="cd-lista__texto"><span class="cd-lista__titulo">Desativar modo terapeuta</span></span>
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
  private readonly avisos = inject(Avisos);
  private readonly pacientes = inject(PacientesStore);
  private readonly injector = inject(Injector);
  private readonly campo = viewChild<ElementRef<HTMLInputElement>>('campo');

  /** Sair para o diário bloqueia o modo (RN15): quem faz é o layout. */
  protected readonly temDiario = inject(CartaoStore).configurado;
  protected readonly nome = computed(() => this.store.perfil()?.nome ?? '');
  protected readonly maximoNome = NOME_TERAPEUTA_MAX;
  protected readonly editando = signal(false);
  protected readonly rascunho = signal('');
  protected readonly destinos = DESTINOS_TERAPEUTA;
  protected readonly backup = computed(() => resumoBackup(this.store.perfil()?.ultimoBackupEm));
  protected readonly bloqueador = inject(BloquearAgora);
  protected readonly resumo = computed(() => resumoBloqueio(this.sessao.bloqueio()));

  protected editar(): void {
    this.rascunho.set(this.nome());
    this.editando.set(true);
    afterNextRender(() => this.campo()?.nativeElement.focus(), { injector: this.injector });
  }

  protected async salvarNome(evento: Event): Promise<void> {
    evento.preventDefault();
    try {
      await this.pacientes.definirNome(this.rascunho());
    } catch (erro) {
      this.avisos.falha(erro);
      return;
    }
    this.editando.set(false);
    this.avisos.info('Nome salvo.');
  }
}
