import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  MODULOS_HABILIDADES,
  SUBSECOES_HABILIDADES,
  buscarHabilidade,
  canonizarHabilidades,
  nomeHabilidade,
  type Habilidade,
} from '@cartao/shared/models';
import { naOrdemDoCatalogo } from '@cartao/shared/domain';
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

interface Grupo {
  /** `null` = parte do módulo sem subseção. */
  subsecao: string | null;
  habilidades: readonly Habilidade[];
}

const marcadasTexto = (n: number) => `${n} ${n === 1 ? 'marcada' : 'marcadas'}`;

/** Divide as habilidades do módulo pela subseção, na ordem do catálogo (sem subseção primeiro). */
function agrupar(habilidades: readonly Habilidade[]): Grupo[] {
  const grupos: Grupo[] = [{ subsecao: null, habilidades: habilidades.filter((h) => !h.subsecao) }];
  for (const [id, nome] of Object.entries(SUBSECOES_HABILIDADES)) {
    const daSubsecao = habilidades.filter((h) => h.subsecao === id);
    if (daSubsecao.length) grupos.push({ subsecao: nome, habilidades: daSubsecao });
  }
  return grupos;
}

/**
 * Habilidades do dia: "Marcadas hoje", abas dos 4 módulos e chips que marcam
 * com um toque. Cada chip é um item com o botão de marcar; o espaço à direita
 * fica para o botão de explicação (#16). Somente leitura: só as marcadas,
 * agrupadas por módulo.
 */
@Component({
  selector: 'cd-lista-habilidades',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone],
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
      gap: 8px;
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
    }
  `,
  template: `
    @if (editavel()) {
      <div class="inicio">
        @if (marcadasLista().length) {
          <div class="marcadas">
            <p class="marcadas__titulo" id="marcadas-titulo">
              Marcadas {{ rotuloDia() }} ({{ marcadasLista().length }})
            </p>
            <ul aria-labelledby="marcadas-titulo">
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
      </div>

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
            </li>
          }
        </ul>
      }
    } @else {
      <div class="leitura">
        @for (g of leitura(); track g.modulo) {
          <div>
            <h3>{{ g.modulo }}</h3>
            <ul>
              @for (m of g.itens; track m.id) {
                <li>
                  · <span [attr.lang]="m.idioma">{{ m.nome }}</span>
                </li>
              }
            </ul>
          </div>
        } @empty {
          <p class="cd-ajuda">Nenhuma habilidade marcada neste dia.</p>
        }
      </div>
    }
  `,
})
export class ListaHabilidades {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Ids marcados no dia (ids legados e desconhecidos também aparecem). */
  readonly marcadas = input.required<readonly string[]>();
  readonly editavel = input(true);
  /** "hoje" ou "neste dia". */
  readonly rotuloDia = input<'hoje' | 'neste dia'>('hoje');
  readonly alternar = output<AlternarHabilidade>();

  protected readonly modulos = MODULOS_HABILIDADES;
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
   * anterior, se era o último da fila). Sem nenhum, ao início do bloco: a
   * primeira aba (o campo de busca, quando entrar, passa a ser o início).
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
          raiz.querySelector<HTMLElement>('.modulo');
        alvo?.focus();
      },
      { injector: this.injector },
    );
  }
}
