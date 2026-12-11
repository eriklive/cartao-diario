import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  MODULOS_HABILIDADES,
  SUBSECOES_HABILIDADES,
  buscarHabilidade,
  canonizarHabilidades,
  explicacaoHabilidade,
  nomeHabilidade,
  type Habilidade,
} from '@cartao/shared/models';
import { buscarHabilidades, naOrdemDoCatalogo, normalizarBusca, type ResultadoBusca } from '@cartao/shared/domain';
import { ExplicacaoHabilidadeBloco, idTituloExplicacao } from './explicacao-habilidade';
import { Folha } from './folha';
import { NgTemplateOutlet } from '@angular/common';
import { Icone } from './icone';

export interface AlternarHabilidade {
  id: string;
  marcada: boolean;
}

interface ItemMarcado {
  id: string;
  nome: string;
  idioma?: 'en';
}

/** A habilidade tem texto de explicação (sem ele: "Outra", legado, desconhecido → sem (?)). */
const temExplicacao = (id: string) => !!explicacaoHabilidade(id);

interface Grupo {
  /** `null` = parte do módulo sem subseção. */
  subsecao: string | null;
  habilidades: readonly Habilidade[];
}

const marcadasTexto = (n: number) => `${n} ${n === 1 ? 'marcada' : 'marcadas'}`;

/** Contagem anunciada pela busca (UX da #15, seção 8). */
export function textoContagemBusca(n: number): string {
  if (n === 0) return 'Nenhuma habilidade encontrada';
  return n === 1 ? '1 habilidade encontrada' : `${n} habilidades encontradas`;
}

/** Atraso da contagem depois da última tecla, para o leitor de tela não falar a cada letra. */
export const ATRASO_CONTAGEM_MS = 400;

interface ItemResultado {
  habilidade: Habilidade;
  /** "Também chamada de: …" ou "Em inglês: …"; ausente quando bateu o nome. */
  prefixo?: string;
  termo?: string;
  /** Inglês ganha `lang="en"`. */
  termoEmIngles: boolean;
  /** "Efetividade Interpessoal · Caminho do Meio". */
  modulo: string;
}

let proximoId = 0;

/** Divide as habilidades do módulo pela subseção, na ordem do catálogo (sem subseção primeiro). */
function agrupar(habilidades: readonly Habilidade[]): Grupo[] {
  const grupos: Grupo[] = [{ subsecao: null, habilidades: habilidades.filter((h) => !h.subsecao) }];
  for (const [id, nome] of Object.entries(SUBSECOES_HABILIDADES)) {
    const daSubsecao = habilidades.filter((h) => h.subsecao === id);
    if (daSubsecao.length) grupos.push({ subsecao: nome, habilidades: daSubsecao });
  }
  return grupos;
}

function itemResultado({ habilidade, motivo, termo }: ResultadoBusca): ItemResultado {
  const modulo = MODULOS_HABILIDADES.find((m) => m.id === habilidade.moduloId)?.nome ?? habilidade.moduloId;
  const subsecao = habilidade.subsecao ? SUBSECOES_HABILIDADES[habilidade.subsecao] : undefined;
  return {
    habilidade,
    prefixo: motivo === 'apelido' ? 'Também chamada de:' : motivo === 'original' ? 'Em inglês:' : undefined,
    termo,
    termoEmIngles: motivo === 'original',
    modulo: subsecao ? `${modulo} · ${subsecao}` : modulo,
  };
}

/**
 * Habilidades do dia: busca pelo nome que a pessoa usa, "Marcadas hoje", abas dos 4 módulos e chips que marcam
 * com um toque. Cada chip é um item com o botão de marcar e, ao lado, o (?)
 * que abre a explicação numa folha (#30), sem marcar nada. Sem explicação, o
 * espaço do (?) fica reservado. Somente leitura: só as marcadas, agrupadas por
 * módulo, e o (?) continua ativo.
 */
@Component({
  selector: 'cd-lista-habilidades',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, ExplicacaoHabilidadeBloco, Folha, Icone],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .marcadas {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .marcadas__titulo {
      font-size: 15px;
      font-weight: 700;
    }
    .marcadas ul {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .marcada {
      display: flex;
      align-items: center;
      gap: 2px;
      min-height: 44px;
      padding: 0 0 0 14px;
      border-radius: 22px;
      background: var(--cd-primaria-suave);
      color: var(--cd-primaria);
      font-size: 14px;
      font-weight: 700;
      overflow-wrap: anywhere;
    }
    .marcada .cd-botao-icone {
      color: var(--cd-primaria);
    }
    .modulos {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .modulo {
      min-height: 44px;
      padding: 6px 14px;
      border-radius: 22px;
      font-size: 14px;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 6px;
      text-align: left;
      background: var(--cd-superficie);
      color: var(--cd-texto);
      border: 1px solid var(--cd-icone-inativo);
    }
    .modulo[aria-pressed='true'] {
      background: var(--cd-primaria);
      color: #ffffff;
      border-color: var(--cd-primaria);
    }
    .contagem {
      display: inline-grid;
      place-items: center;
      min-width: 20px;
      height: 20px;
      padding: 0 4px;
      border-radius: 10px;
      font-size: 12px;
      background: var(--cd-primaria-suave);
      color: var(--cd-primaria);
    }
    .subsecao {
      margin-top: 6px;
    }
    .chips {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr));
      gap: 8px;
    }
    .item {
      display: flex;
      align-items: stretch;
      gap: 4px;
    }
    /* Divisor entre marcar e (?): dois alvos, ao menos 8 px entre eles. */
    .divisor {
      flex-shrink: 0;
      width: 1px;
      margin: 6px 0;
      background: var(--cd-divisor);
    }
    .explicar {
      flex-shrink: 0;
      align-self: center;
      color: var(--cd-texto-suave);
    }
    .explicar--vazio {
      width: 44px;
      height: 44px;
    }
    .habilidade {
      flex: 1;
      min-width: 0;
      min-height: 56px;
      padding: 10px 12px;
      border-radius: var(--cd-raio-p);
      font-size: 14px;
      line-height: 1.3;
      text-align: left;
      display: flex;
      align-items: center;
      gap: 10px;
      background: var(--cd-superficie);
      color: var(--cd-texto);
      border: 2px solid var(--cd-borda);
      overflow-wrap: anywhere;
    }
    .habilidade[aria-pressed='true'] {
      color: var(--cd-primaria);
      border-color: var(--cd-primaria);
      font-weight: 700;
    }
    .caixa {
      flex-shrink: 0;
      width: 22px;
      height: 22px;
      border-radius: 6px;
      display: grid;
      place-items: center;
      background: var(--cd-superficie);
      border: 2px solid var(--cd-icone-inativo);
      color: #ffffff;
    }
    [aria-pressed='true'] > .caixa {
      background: var(--cd-primaria);
      border-color: var(--cd-primaria);
    }
    .busca {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .busca__campo {
      position: relative;
      display: flex;
      align-items: center;
    }
    .busca__icone {
      position: absolute;
      left: 12px;
      color: var(--cd-texto-suave);
      pointer-events: none;
    }
    .busca input {
      padding-left: 42px;
      padding-right: 48px;
      font-size: 17px;
      scroll-margin-top: 16px;
      appearance: none;
    }
    .busca input::-webkit-search-cancel-button {
      appearance: none;
      display: none;
    }
    .busca__limpar {
      position: absolute;
      right: 4px;
    }
    .resultados {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .resultados .habilidade {
      align-items: flex-start;
    }
    .habilidade__textos {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .habilidade__linha {
      display: block;
    }
    .habilidade__detalhe {
      font-size: 13px;
      font-weight: 400;
      color: var(--cd-texto-suave);
    }
    .sem-resultado {
      align-items: flex-start;
    }
    .leitura {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .leitura h3 {
      font-size: 15px;
    }
    .leitura li {
      padding-left: 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 44px;
    }
  `,
  template: `
    @if (editavel() || marcadasLista().length) {
      <p class="cd-ajuda">Não lembra o que é? Toque no (?) ao lado do nome.</p>
    }
    @if (editavel()) {
      <div class="busca">
        <label class="cd-rotulo-campo" [for]="uid + '-busca'">Buscar habilidade</label>
        <div class="busca__campo">
          <cd-icone class="busca__icone" nome="busca" [tamanho]="20" />
          <input
            #campo
            class="cd-campo"
            type="search"
            [id]="uid + '-busca'"
            placeholder="Pelo nome que você usa"
            enterkeyhint="search"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            [value]="busca()"
            (input)="digitar(campo.value)"
            (keydown.escape)="aoEsc($event)"
            (focus)="mostrarCampo()"
          />
          @if (busca()) {
            <button
              type="button"
              class="cd-botao-icone busca__limpar"
              aria-label="Limpar busca"
              (click)="limparBusca()"
            >
              <cd-icone nome="fechar" [tamanho]="20" />
            </button>
          }
        </div>
        <p class="cd-ajuda busca__contagem" aria-live="polite">{{ anuncio() }}</p>
      </div>

      @if (marcadasLista().length) {
        <div class="marcadas">
          <p class="marcadas__titulo" [id]="uid + '-marcadas'">
            Marcadas {{ rotuloDia() }} ({{ marcadasLista().length }})
          </p>
          <ul [attr.aria-labelledby]="uid + '-marcadas'">
            @for (m of marcadasLista(); track m.id) {
              <li class="marcada">
                <span [attr.lang]="m.idioma">{{ m.nome }}</span>
                <button
                  type="button"
                  class="cd-botao-icone"
                  [attr.data-desmarcar]="m.id"
                  [attr.aria-label]="'Desmarcar ' + m.nome"
                  (click)="desmarcarPorMarcadas(m.id)"
                >
                  <cd-icone nome="fechar" [tamanho]="16" />
                </button>
              </li>
            }
          </ul>
        </div>
      }

      @if (buscando()) {
        @if (resultados().length) {
          <ul class="resultados">
            @for (r of resultados(); track r.habilidade.id; let i = $index) {
              <li class="item">
                <button
                  type="button"
                  class="habilidade"
                  [attr.aria-pressed]="conjunto().has(r.habilidade.id)"
                  [attr.aria-describedby]="(r.prefixo ? uid + '-r' + i + '-termo ' : '') + uid + '-r' + i + '-modulo'"
                  (click)="alternar.emit({ id: r.habilidade.id, marcada: !conjunto().has(r.habilidade.id) })"
                >
                  <span class="caixa" aria-hidden="true">
                    @if (conjunto().has(r.habilidade.id)) {
                      <cd-icone nome="check" [tamanho]="14" [espessura]="3.5" />
                    }
                  </span>
                  <span class="habilidade__textos">
                    <span [attr.lang]="r.habilidade.idioma">{{ r.habilidade.nome }}</span>
                    <span class="habilidade__detalhe" aria-hidden="true">
                      @if (r.prefixo) {
                        <span class="habilidade__linha" [id]="uid + '-r' + i + '-termo'"
                          >{{ r.prefixo }} <span [attr.lang]="r.termoEmIngles ? 'en' : null">{{ r.termo }}</span></span
                        >
                      }
                      <span class="habilidade__linha" [id]="uid + '-r' + i + '-modulo'">{{ r.modulo }}</span>
                    </span>
                  </span>
                </button>
                <ng-container
                  [ngTemplateOutlet]="explicar"
                  [ngTemplateOutletContext]="{ $implicit: r.habilidade.id, nome: r.habilidade.nome }"
                />
              </li>
            }
          </ul>
        } @else {
          <div class="cd-cartao sem-resultado">
            <p>
              Não achamos “{{ busca().trim() }}” no catálogo. Se é algo que você praticou, dá para marcar “Outra” no
              módulo que combinou com sua terapeuta.
            </p>
            <button type="button" class="cd-botao cd-botao--pequeno" (click)="limparBusca()">Limpar busca</button>
          </div>
        }
      } @else {
        <div class="modulos" role="group" aria-label="Módulos de habilidades">
          @for (m of modulos; track m.id; let i = $index) {
            <button type="button" class="modulo" [attr.aria-pressed]="modulo() === i" (click)="modulo.set(i)">
              {{ m.nome }}
              @if (contagemPorModulo()[i]; as n) {
                <span class="contagem" aria-hidden="true">{{ n }}</span>
                <span class="cd-visualmente-oculto"> ({{ marcadasTexto(n) }})</span>
              }
            </button>
          }
        </div>

        @for (g of grupos(); track g.subsecao) {
          @if (g.subsecao) {
            <h3 class="cd-rotulo-secao subsecao">{{ g.subsecao }}</h3>
          }
          <ul class="chips">
            @for (h of g.habilidades; track h.id) {
              <li class="item">
                <button
                  type="button"
                  class="habilidade"
                  [attr.aria-pressed]="conjunto().has(h.id)"
                  (click)="alternar.emit({ id: h.id, marcada: !conjunto().has(h.id) })"
                >
                  <span class="caixa" aria-hidden="true">
                    @if (conjunto().has(h.id)) {
                      <cd-icone nome="check" [tamanho]="14" [espessura]="3.5" />
                    }
                  </span>
                  <span [attr.lang]="h.idioma">{{ h.nome }}</span>
                </button>
                <ng-container
                  [ngTemplateOutlet]="explicar"
                  [ngTemplateOutletContext]="{ $implicit: h.id, nome: h.nome }"
                />
              </li>
            }
          </ul>
        }
      }
    } @else {
      <div class="leitura">
        @for (g of leitura(); track g.modulo) {
          <div>
            <h3>{{ g.modulo }}</h3>
            <ul>
              @for (m of g.itens; track m.id) {
                <li>
                  <span
                    >· <span [attr.lang]="m.idioma">{{ m.nome }}</span></span
                  >
                  <ng-container
                    [ngTemplateOutlet]="explicar"
                    [ngTemplateOutletContext]="{ $implicit: m.id, nome: m.nome }"
                  />
                </li>
              }
            </ul>
          </div>
        } @empty {
          <p class="cd-ajuda">Nenhuma habilidade marcada neste dia.</p>
        }
      </div>
    }

    <!-- (?): irmão do botão de marcar, nunca dentro dele nem de um fieldset desabilitado (RN8). -->
    <ng-template #explicar let-id let-nome="nome">
      <span class="divisor" aria-hidden="true"></span>
      @if (temExplicacao(id)) {
        <button
          type="button"
          class="cd-botao-icone explicar"
          [attr.data-explicar]="id"
          [attr.aria-label]="'O que é ' + nome + '?'"
          (click)="abrirExplicacao(id)"
        >
          <cd-icone nome="ajuda" [tamanho]="20" />
        </button>
      } @else {
        <span class="explicar explicar--vazio" aria-hidden="true"></span>
      }
    </ng-template>

    <cd-folha
      [aberta]="!!explicando()"
      [rotuladoPor]="idTituloAberto()"
      [devolverFocoA]="focoDeVolta"
      (fechar)="fecharExplicacao()"
    >
      @if (explicando(); as id) {
        <cd-explicacao-habilidade [habilidadeId]="id" />
      }
      <button cdFolhaRodape type="button" class="cd-botao cd-botao--largo" (click)="fecharExplicacao()">Fechar</button>
    </cd-folha>
  `,
})
export class ListaHabilidades {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly campo = viewChild<ElementRef<HTMLInputElement>>('campo');
  private temporizador: ReturnType<typeof setTimeout> | undefined;
  private temporizadorCampo: ReturnType<typeof setTimeout> | undefined;

  protected readonly uid = `cd-habilidades-${proximoId++}`;

  /** Ids marcados no dia (ids legados e desconhecidos também aparecem). */
  readonly marcadas = input.required<readonly string[]>();
  readonly editavel = input(true);
  /** "hoje" ou "neste dia". */
  readonly rotuloDia = input<'hoje' | 'neste dia'>('hoje');
  /** Data do dia. As setas reaproveitam a página e esta lista; ao mudar, a busca volta vazia. */
  readonly data = input<string>();
  readonly alternar = output<AlternarHabilidade>();

  protected readonly modulos = MODULOS_HABILIDADES;
  protected readonly temExplicacao = temExplicacao;

  /** Habilidade com a explicação aberta na folha. Abrir e fechar não grava nada nem emite `alternar`. */
  protected readonly explicando = signal<string | null>(null);
  /** Último (?) usado: se a lista for recriada, o foco volta a ele pelo id. */
  private ultimoExplicado: string | null = null;
  protected readonly idTituloAberto = computed(() => {
    const id = this.explicando();
    return id ? idTituloExplicacao(id) : undefined;
  });
  protected readonly focoDeVolta = (): HTMLElement | null => {
    const id = this.ultimoExplicado;
    if (!id) return null;
    return (
      [...this.host.nativeElement.querySelectorAll<HTMLElement>('[data-explicar]')].find(
        (el) => el.dataset['explicar'] === id,
      ) ?? null
    );
  };
  protected readonly modulo = signal(0);
  protected readonly marcadasTexto = marcadasTexto;

  protected readonly marcadasLista = computed<ItemMarcado[]>(() =>
    naOrdemDoCatalogo(canonizarHabilidades(this.marcadas())).map((id) => ({
      id,
      nome: nomeHabilidade(id),
      idioma: buscarHabilidade(id)?.idioma,
    })),
  );
  protected readonly conjunto = computed(() => new Set(canonizarHabilidades(this.marcadas())));
  protected readonly contagemPorModulo = computed(() =>
    this.modulos.map((m) => m.habilidades.filter((h) => this.conjunto().has(h.id)).length),
  );
  protected readonly grupos = computed(() => agrupar(this.modulos[this.modulo()].habilidades));

  /** Texto da busca. Não é salvo: ao trocar de dia ou reabrir, volta vazio. */
  protected readonly busca = signal('');
  protected readonly buscando = computed(() => normalizarBusca(this.busca()) !== '');
  protected readonly resultados = computed(() => buscarHabilidades(this.busca()).map(itemResultado));
  /** Contagem lida pelo leitor de tela, atualizada {@link ATRASO_CONTAGEM_MS} depois da última tecla. */
  protected readonly anuncio = signal('');

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.temporizador);
      clearTimeout(this.temporizadorCampo);
    });
    effect(() => {
      this.data();
      untracked(() => this.zerarBusca());
    });
  }

  private zerarBusca(): void {
    clearTimeout(this.temporizador);
    this.busca.set('');
    this.anuncio.set('');
  }

  protected digitar(texto: string): void {
    this.busca.set(texto);
    clearTimeout(this.temporizador);
    if (!this.buscando()) {
      this.anuncio.set('');
      return;
    }
    this.temporizador = setTimeout(
      () => this.anuncio.set(textoContagemBusca(this.resultados().length)),
      ATRASO_CONTAGEM_MS,
    );
  }

  /** Limpa a busca: as abas voltam na aba em que a pessoa estava e o foco vai ao campo. */
  protected limparBusca(): void {
    this.zerarBusca();
    this.campo()?.nativeElement.focus();
  }

  /** Esc limpa a busca; com o campo vazio, deixa o Esc seguir (ex.: fechar uma folha). */
  protected aoEsc(evento: Event): void {
    if (!this.busca()) return;
    evento.preventDefault();
    this.limparBusca();
  }

  /**
   * Ao focar, leva o campo para o alto da área visível, para o teclado virtual
   * não cobri-lo nem aos resultados (Safari iOS, WCAG 2.4.11). Espera o
   * teclado abrir; se o campo já está no terço de cima, não rola.
   */
  protected mostrarCampo(): void {
    const campo = this.campo()?.nativeElement;
    if (!campo) return;
    clearTimeout(this.temporizadorCampo);
    this.temporizadorCampo = setTimeout(() => {
      const visivel = window.visualViewport?.height ?? window.innerHeight;
      const { top } = campo.getBoundingClientRect();
      if (top >= 0 && top <= visivel / 3) return;
      campo.scrollIntoView?.({ block: 'start' });
    }, 300);
  }

  /** Abre a folha com o foco no título. Toque duplo abre uma folha só. */
  protected abrirExplicacao(id: string): void {
    if (this.explicando() || !temExplicacao(id)) return;
    this.ultimoExplicado = id;
    this.explicando.set(id);
    afterNextRender(() => this.host.nativeElement.ownerDocument.getElementById(idTituloExplicacao(id))?.focus(), {
      injector: this.injector,
    });
  }

  protected fecharExplicacao(): void {
    this.explicando.set(null);
  }

  protected readonly leitura = computed(() => {
    const porModulo = new Map<string, ItemMarcado[]>();
    for (const m of this.marcadasLista()) {
      const h = buscarHabilidade(m.id);
      const modulo = (h && this.modulos.find((x) => x.id === h.moduloId)?.nome) ?? 'Outras';
      porModulo.set(modulo, [...(porModulo.get(modulo) ?? []), m]);
    }
    return [...porModulo].map(([modulo, itens]) => ({ modulo, itens }));
  });

  /**
   * Desmarca por "Marcadas hoje" e leva o foco ao próximo chip marcado (ou ao
   * anterior, se era o último da fila). Sem nenhum, ao campo de busca, que é
   * o início do bloco.
   */
  protected desmarcarPorMarcadas(id: string): void {
    const ids = this.marcadasLista().map((m) => m.id);
    const i = ids.indexOf(id);
    const destino = ids[i + 1] ?? ids[i - 1];
    this.alternar.emit({ id, marcada: false });
    afterNextRender(
      () => {
        const raiz = this.host.nativeElement;
        const alvo =
          (destino &&
            [...raiz.querySelectorAll<HTMLElement>('[data-desmarcar]')].find(
              (el) => el.dataset['desmarcar'] === destino,
            )) ||
          this.campo()?.nativeElement;
        alvo?.focus();
      },
      { injector: this.injector },
    );
  }
}
