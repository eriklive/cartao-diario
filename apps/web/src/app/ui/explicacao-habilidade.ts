import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  AVISO_SAUDE_TIP,
  LINHA_SEGURANCA_CRISE,
  MODULOS_HABILIDADES,
  SUBSECOES_HABILIDADES,
  buscarHabilidade,
  explicacaoHabilidade,
} from '@cartao/shared/models';
import { ApoioCvv } from './apoio';
import { Icone } from './icone';

/** `id` do título da explicação, estável e seguro para `aria-labelledby` (`tolerancia.tip` → `explicacao-titulo-tolerancia-tip`). */
export function idTituloExplicacao(habilidadeId: string): string {
  return `explicacao-titulo-${habilidadeId.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}`;
}

/**
 * Explicação curta de uma habilidade: o mesmo bloco na folha da página do dia
 * e na sanfona do guia (UX da #16, 4.2 a 4.4).
 *
 * Ordem fixa: módulo e nome (com `mostrarCabecalho`) → "O que quer dizer" (só
 * siglas) → "Para que serve" → "Quando usar" → "Cuide da sua saúde" (só com
 * aviso de saúde) → linha de segurança e CVV (só habilidades de crise).
 * Id sem explicação não renderiza nada (RN13).
 */
@Component({
  selector: 'cd-explicacao-habilidade',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ApoioCvv, Icone],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    :host(:empty) {
      display: none;
    }
    .cabecalho,
    .bloco {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .titulo {
      font-size: 22px;
      line-height: 1.25;
      overflow-wrap: anywhere;
    }
    .texto {
      font-size: 16px;
      line-height: 1.5;
      color: var(--cd-texto);
    }
    .aviso-saude {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .aviso-saude__titulo {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 700;
    }
    .aviso-saude__titulo cd-icone {
      color: var(--cd-alerta-icone);
    }
    .seguranca {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .seguranca .texto {
      font-size: 15px;
    }
  `,
  template: `
    @if (explicacao(); as e) {
      @if (mostrarCabecalho()) {
        <div class="cabecalho">
          <p class="cd-rotulo-secao modulo">{{ rotuloModulo() }}</p>
          @switch (nivelTitulo()) {
            @case (3) {
              <h3 class="titulo" [id]="idTitulo()" tabindex="-1">
                <span [attr.lang]="habilidade()?.idioma ?? null">{{ habilidade()?.nome }}</span>
              </h3>
            }
            @case (4) {
              <h4 class="titulo" [id]="idTitulo()" tabindex="-1">
                <span [attr.lang]="habilidade()?.idioma ?? null">{{ habilidade()?.nome }}</span>
              </h4>
            }
            @default {
              <h2 class="titulo" [id]="idTitulo()" tabindex="-1">
                <span [attr.lang]="habilidade()?.idioma ?? null">{{ habilidade()?.nome }}</span>
              </h2>
            }
          }
        </div>
      }
      @if (e.sigla) {
        <div class="bloco sigla">
          <p class="cd-rotulo-secao">O que quer dizer</p>
          <p class="texto">{{ e.sigla }}</p>
        </div>
      }
      <div class="bloco para-que-serve">
        <p class="cd-rotulo-secao">Para que serve</p>
        <p class="texto">{{ e.paraQueServe }}</p>
      </div>
      <div class="bloco quando-usar">
        <p class="cd-rotulo-secao">Quando usar</p>
        <p class="texto">{{ e.quandoUsar }}</p>
      </div>
      @if (e.avisoSaude) {
        <div class="aviso-saude cd-aviso cd-aviso--alerta">
          <p class="aviso-saude__titulo"><cd-icone nome="alerta" [tamanho]="20" />{{ avisoSaude.titulo }}</p>
          <p>{{ avisoSaude.texto }}</p>
        </div>
      }
      @if (e.crise) {
        <div class="seguranca">
          <p class="texto">{{ linhaSeguranca }}</p>
          <cd-apoio-cvv />
        </div>
      }
    }
  `,
})
export class ExplicacaoHabilidadeBloco {
  readonly habilidadeId = input.required<string>();
  /** Nível do título com o nome (2 na folha). */
  readonly nivelTitulo = input<2 | 3 | 4>(2);
  /** Linha do módulo e título com o nome. O guia usa sem (o nome já está no botão da sanfona). */
  readonly mostrarCabecalho = input(true);

  protected readonly avisoSaude = AVISO_SAUDE_TIP;
  protected readonly linhaSeguranca = LINHA_SEGURANCA_CRISE;

  protected readonly explicacao = computed(() => explicacaoHabilidade(this.habilidadeId()));
  protected readonly habilidade = computed(() => buscarHabilidade(this.habilidadeId()));
  protected readonly idTitulo = computed(() => idTituloExplicacao(this.habilidadeId()));
  protected readonly rotuloModulo = computed(() => {
    const h = this.habilidade();
    if (!h) return '';
    const modulo = MODULOS_HABILIDADES.find((m) => m.id === h.moduloId)?.nome ?? '';
    return h.subsecao ? `${modulo} · ${SUBSECOES_HABILIDADES[h.subsecao]}` : modulo;
  });
}
