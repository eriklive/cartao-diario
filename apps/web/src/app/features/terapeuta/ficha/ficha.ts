import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { formatarDataNumerica, linkTelefone } from '@cartao/shared/domain';
import type { ContatoEmergencia } from '@cartao/shared/models';
import { FocoDaTela } from '../../../core/foco-da-tela';
import { PacientesStore, TEXTO_FICHA_INEXISTENTE } from '../../../core/terapeuta/pacientes';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { ApoioCvv } from '../../../ui/apoio';
import { Avisos } from '../../../ui/avisos';
import { Cabecalho } from '../../../ui/cabecalho';
import { Dialogo } from '../../../ui/dialogo';
import { Folha } from '../../../ui/folha';
import { Icone } from '../../../ui/icone';
import { DESTINOS_TERAPEUTA } from '../../../ui/menu-principal';
import { AvisosDePaciente } from '../avisos-de-paciente';
import { BloquearAgora } from '../botao-bloquear';
import { EstadoListaPacientes } from '../pacientes/estado-lista';
import { ApagarDeVez } from './apagar-de-vez';
import { textoApagado, textoEncerrado, textoVoltouParaAtivos } from './textos';

const nomeDoContato = (c: ContatoEmergencia) => c.nome || 'Contato';

/** Ficha do paciente (RN19 a RN21): contatos de emergência primeiro, depois o apoio e o básico. */
@Component({
  selector: 'cd-ficha-paciente',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ApagarDeVez, ApoioCvv, Cabecalho, Dialogo, Folha, Icone, RouterLink],
  styles: `
    section,
    .acoes-folha {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    ul.contatos {
      gap: 0;
      padding: 4px 16px;
    }
    .contatos li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
      padding: 12px 0;
    }
    .contatos li + li {
      border-top: 1px solid var(--cd-divisor);
    }
    .quem {
      display: flex;
      flex-direction: column;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .quem b {
      font-size: 17px;
    }
    .ligar {
      min-width: 88px;
      margin-left: auto;
    }
    .observacao {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    h2.titulo-folha {
      font-size: 20px;
    }
    .vazio {
      align-items: flex-start;
    }
    .encerrada {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 10px;
    }
    .perigo {
      color: var(--cd-perigo);
    }
  `,
  template: `
    <main class="cd-tela">
      <cd-cabecalho
        [titulo]="paciente()?.nome ?? 'Ficha'"
        selo="Modo terapeuta"
        [voltarPara]="voltarPara()"
        [voltarNoHistorico]="true"
        [menu]="true"
        [destinosMenu]="destinos"
      >
        @if (desde(); as mes) {
          Em acompanhamento desde {{ mes }}
        }
        @if (paciente()) {
          <button
            cdAcoes
            type="button"
            class="cd-botao-icone"
            aria-label="Mais ações"
            aria-haspopup="dialog"
            [attr.aria-expanded]="menuAberto()"
            (click)="menuAberto.set(true)"
          >
            <cd-icone nome="mais-acoes" [tamanho]="22" />
          </button>
        }
      </cd-cabecalho>

      <div class="cd-conteudo">
        @if (paciente(); as p) {
          @if (p.encerradoEm) {
            <div class="cd-aviso encerrada">
              <p>Acompanhamento encerrado em {{ data(p.encerradoEm) }}.</p>
              <button type="button" class="cd-botao" (click)="reativar()">Reativar acompanhamento</button>
            </div>
          }

          <section aria-labelledby="sec-contatos">
            <h2 id="sec-contatos" class="cd-rotulo-secao">Contatos de emergência</h2>
            @if (p.contatos.length) {
              <ul class="cd-cartao contatos">
                @for (c of p.contatos; track c.id) {
                  <li>
                    <span class="quem">
                      <b>{{ titulo(c) }}</b>
                      <span>{{ c.telefone }}</span>
                    </span>
                    <a class="cd-botao cd-botao--primario ligar" [href]="tel(c.telefone)" [attr.aria-label]="rotulo(c)">
                      <cd-icone nome="telefone" [tamanho]="18" />Ligar
                    </a>
                  </li>
                }
              </ul>
            } @else {
              <div class="cd-cartao vazio">
                <p>Nenhum contato de emergência ainda.</p>
                <a class="cd-botao" [routerLink]="rotaEditar()" [queryParams]="{ contato: 'novo' }">
                  <cd-icone nome="mais" [tamanho]="18" />Adicionar contato
                </a>
              </div>
            }
          </section>

          <cd-apoio-cvv variante="ficha" />

          <section aria-labelledby="sec-basicas">
            <h2 id="sec-basicas" class="cd-rotulo-secao">Informações básicas</h2>
            <div class="cd-cartao">
              @if (p.inicioEm) {
                <p>Início: {{ data(p.inicioEm) }}</p>
              }
              @if (p.observacao) {
                <div>
                  <p>Observação:</p>
                  <p class="observacao">{{ p.observacao }}</p>
                </div>
              }
              <a class="cd-botao" [routerLink]="rotaEditar()">Editar ficha</a>
            </div>
          </section>
        } @else if (aberto() && !apagando()) {
          <p>{{ textoInexistente }}</p>
          <a class="cd-botao" routerLink="/terapeuta/pacientes">Ver pacientes</a>
        }
      </div>

      <cd-folha [aberta]="menuAberto()" rotuladoPor="titulo-acoes" (fechar)="menuAberto.set(false)">
        <h2 id="titulo-acoes" class="titulo-folha">Mais ações</h2>
        <div class="acoes-folha">
          <button type="button" class="cd-botao" (click)="bloquear()">
            <cd-icone nome="cadeado" [tamanho]="18" />Bloquear agora
          </button>
          <button type="button" class="cd-botao" (click)="editar()">Editar ficha</button>
          @if (paciente()?.encerradoEm) {
            <button type="button" class="cd-botao" (click)="menuAberto.set(false); reativar()">
              Reativar acompanhamento
            </button>
            <button type="button" class="cd-botao perigo" (click)="pedir('apagar')">Apagar de vez</button>
          } @else {
            <button type="button" class="cd-botao" (click)="pedir('encerrar')">Encerrar acompanhamento</button>
          }
          <button type="button" class="cd-botao cd-botao--texto" (click)="menuAberto.set(false)">Cancelar</button>
        </div>
      </cd-folha>

      @if (paciente(); as p) {
        <cd-dialogo
          [aberto]="dialogo() === 'encerrar'"
          [titulo]="'Encerrar o acompanhamento de ' + p.nome + '?'"
          mensagem="A ficha vai para Encerrados com a data de hoje. Nada é apagado e dá para reativar quando quiser."
          rotuloConfirmar="Encerrar"
          (cancelar)="dialogo.set(null)"
          (confirmar)="encerrar()"
        />
        <cd-apagar-de-vez
          [aberto]="dialogo() === 'apagar'"
          [paciente]="p"
          (cancelar)="dialogo.set(null)"
          (confirmado)="apagar()"
        />
      }
    </main>
  `,
})
export class FichaPacientePagina {
  private readonly pacientes = inject(PacientesStore);
  private readonly store = inject(TerapeutaStore);
  private readonly router = inject(Router);
  private readonly foco = inject(FocoDaTela);
  private readonly bloqueador = inject(BloquearAgora);
  private readonly lista = inject(EstadoListaPacientes);
  private readonly avisos = inject(Avisos);
  private readonly avisosDePaciente = inject(AvisosDePaciente);
  private readonly documento = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  readonly id = input.required<string>();

  protected readonly destinos = DESTINOS_TERAPEUTA;
  protected readonly textoInexistente = TEXTO_FICHA_INEXISTENTE;
  protected readonly data = formatarDataNumerica;
  protected readonly tel = linkTelefone;
  protected readonly menuAberto = signal(false);
  protected readonly dialogo = signal<'encerrar' | 'apagar' | null>(null);
  protected readonly apagando = signal(false);
  protected readonly paciente = computed(() => this.pacientes.pacientes().find((p) => p.id === this.id()));
  /** Com o modo bloqueado os dados somem: aí não é "ficha inexistente". */
  protected readonly aberto = computed(() => this.store.perfil() !== null);
  protected readonly rotaEditar = computed(() => ['/terapeuta/pacientes', this.id(), 'editar']);
  protected readonly voltarPara = computed(() =>
    this.lista.aba() === 'encerrados' ? '/terapeuta/pacientes?aba=encerrados' : '/terapeuta/pacientes',
  );
  protected readonly desde = computed(() => {
    const p = this.paciente();
    if (!p?.inicioEm || p.encerradoEm) return null;
    const [ano, mes] = p.inicioEm.split('-');
    return `${mes}/${ano}`;
  });

  private destruida = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destruida = true));
    effect(() => {
      const id = this.id();
      untracked(() => {
        if (!this.paciente()) return;
        this.pacientes.marcarAberto(id).catch((erro) => console.error('Falha ao anotar a ficha aberta', erro));
      });
    });
  }

  protected titulo(c: ContatoEmergencia): string {
    return [nomeDoContato(c), c.relacao].filter(Boolean).join(' · ');
  }

  protected rotulo(c: ContatoEmergencia): string {
    return `Ligar para ${[nomeDoContato(c), c.relacao].filter(Boolean).join(', ')}`;
  }

  protected pedir(dialogo: 'encerrar' | 'apagar'): void {
    this.menuAberto.set(false);
    this.dialogo.set(dialogo);
  }

  protected async encerrar(): Promise<void> {
    const p = this.paciente();
    this.dialogo.set(null);
    if (!p) return;
    try {
      await this.pacientes.encerrar(p.id);
    } catch (erro) {
      this.avisos.falha(erro);
      return;
    }
    this.avisosDePaciente.info(textoEncerrado(p.nome), {
      rotulo: 'Desfazer',
      executar: () => void this.desfazer(p.id),
    });
    this.focarTitulo();
  }

  protected async reativar(): Promise<void> {
    const p = this.paciente();
    if (!p) return;
    try {
      await this.pacientes.reativar(p.id);
    } catch (erro) {
      this.avisos.falha(erro);
      return;
    }
    this.avisosDePaciente.info(textoVoltouParaAtivos(p.nome));
    this.focarTitulo();
  }

  protected async apagar(): Promise<void> {
    const p = this.paciente();
    if (!p || this.apagando()) return;
    this.apagando.set(true);
    this.dialogo.set(null);
    try {
      await this.pacientes.apagarDeVez(p.id);
    } catch (erro) {
      this.apagando.set(false);
      this.avisos.falha(erro, 'Não deu para apagar agora. Nada foi alterado. Tente de novo.');
      return;
    }
    this.avisosDePaciente.info(textoApagado(p.nome));
    this.foco.focarTituloAoChegar();
    await this.router.navigateByUrl('/terapeuta/pacientes?aba=encerrados', { replaceUrl: true });
  }

  /** "Desfazer" do aviso: vale mesmo que a pessoa já tenha saído da ficha. */
  private async desfazer(id: string): Promise<void> {
    try {
      await this.pacientes.reativar(id);
    } catch (erro) {
      this.avisos.falha(erro);
      return;
    }
    this.focarTitulo();
  }

  /** Depois de o diálogo fechar e a ficha mudar, o foco vai para o título. */
  private focarTitulo(): void {
    if (this.destruida) return;
    afterNextRender(() => this.documento.querySelector<HTMLElement>('main h1')?.focus(), {
      injector: this.injector,
    });
  }

  protected bloquear(): void {
    this.menuAberto.set(false);
    this.bloqueador.bloquear();
  }

  /** Substitui a entrada que a folha empilhou, sem fechá-la antes (como o menu principal). */
  protected editar(): void {
    this.foco.focarTituloAoChegar();
    void this.router.navigate(this.rotaEditar(), { replaceUrl: true });
  }
}
