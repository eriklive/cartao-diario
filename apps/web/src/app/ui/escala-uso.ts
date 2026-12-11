import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output } from '@angular/core';
import { ESCALA_USO_HABILIDADE } from '@cartao/shared/models';
import { Icone } from './icone';

/**
 * Escala H do dia (0–7), opcional. Nenhuma opção marcada é válido; tocar de
 * novo na marcada não desmarca: para tirar a resposta, "Limpar resposta"
 * (fora do grupo). `null` em `responder` = sem resposta.
 */
@Component({
  selector: 'cd-escala-uso',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .opcoes {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr));
      gap: 8px;
    }
    .opcao {
      position: relative;
      min-height: 58px;
      padding: 10px 34px 10px 12px;
      font-size: 14px;
      line-height: 1.3;
      font-weight: 400;
      text-align: left;
      overflow-wrap: anywhere;
    }
    .opcao[aria-checked='true'] {
      font-weight: 700;
      border-width: 3px;
    }
    .marca {
      position: absolute;
      top: 8px;
      right: 8px;
    }
    .resposta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 4px 8px;
    }
  `,
  template: `
    <div
      class="opcoes"
      role="radiogroup"
      [attr.aria-labelledby]="rotuladoPor()"
      [attr.aria-describedby]="descritoPor() || null"
    >
      @for (e of escala; track e.valor) {
        <button
          type="button"
          role="radio"
          class="cd-opcao opcao"
          [attr.aria-checked]="valor() === e.valor"
          (click)="escolher(e.valor)"
        >
          {{ e.valor }} · {{ e.rotulo }}
          @if (valor() === e.valor) {
            <span class="marca"><cd-icone nome="check" [tamanho]="16" [espessura]="3" /></span>
          }
        </button>
      }
    </div>
    <div class="resposta">
      <p class="cd-ajuda">{{ textoResposta() }}</p>
      @if (valor() !== null) {
        <button type="button" class="cd-botao cd-botao--texto" (click)="limpar()">Limpar resposta</button>
      }
    </div>
  `,
})
export class EscalaUso {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Resposta do dia; `null` = sem resposta. */
  readonly valor = input.required<number | null>();
  /** Id do título que nomeia o grupo. */
  readonly rotuladoPor = input.required<string>();
  /** Id da ajuda ("opcional"). */
  readonly descritoPor = input<string>();
  readonly responder = output<number | null>();

  protected readonly escala = ESCALA_USO_HABILIDADE;
  protected readonly textoResposta = computed(() => {
    const v = this.valor();
    const e = v === null ? undefined : ESCALA_USO_HABILIDADE[v];
    return e ? `Resposta: ${e.valor} · ${e.rotulo}` : 'Sem resposta';
  });

  protected escolher(v: number): void {
    if (v !== this.valor()) this.responder.emit(v);
  }

  protected limpar(): void {
    // O botão some com a resposta: o foco volta para o grupo, na primeira opção.
    this.host.nativeElement.querySelector<HTMLElement>('[role="radio"]')?.focus();
    this.responder.emit(null);
  }
}
