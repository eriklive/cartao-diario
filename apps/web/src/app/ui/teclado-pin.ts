import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TEXTO_PIN_MAXIMO, limparPin } from '@cartao/shared/domain';
import { PIN_MAX, PIN_MIN } from '@cartao/shared/models';
import { Icone } from './icone';

let proximoId = 0;

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const DURACAO_TREMOR_MS = 280;

/**
 * Campo do PIN + teclado numérico do app (criar, desbloquear, trocar PIN e
 * desativar o modo). Um único `<input type="password">` que aceita teclado
 * físico, colar e gerenciador de senhas (WCAG 3.3.8); `inputmode="none"` para
 * o teclado do sistema não cobrir o do app. Nunca envia sozinho: só com Enter
 * (`enviar`) ou com o botão da tela.
 */
@Component({
  selector: 'cd-teclado-pin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }
    .linha {
      display: flex;
      align-items: center;
      gap: 8px;
      max-width: 100%;
    }
    .campo {
      position: relative;
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 10px;
      min-height: 44px;
      padding: 10px 12px;
      border-radius: var(--cd-raio-p);
    }
    .campo:focus-within {
      outline: 3px solid var(--cd-primaria);
      outline-offset: 2px;
    }
    .campo[data-invalido='true'] {
      outline-color: var(--cd-perigo);
    }
    /* O campo de verdade fica por cima dos círculos, invisível, para receber
       toque, foco, colar e preenchimento automático. */
    input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      padding: 0;
      border: 0;
      background: transparent;
      color: transparent;
      caret-color: transparent;
      font-size: 16px;
      outline: none;
    }
    input::selection {
      background: transparent;
    }
    .circulo {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      border: 2px solid var(--cd-borda-controle);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      font-weight: 700;
      line-height: 1;
    }
    .circulo--cheio {
      background: var(--cd-primaria);
      border-color: var(--cd-primaria);
      color: var(--cd-sobre-primaria);
    }
    .mostrando .circulo {
      width: 26px;
      height: 26px;
    }
    .desabilitado .circulo {
      border-color: var(--cd-desativado-fundo);
    }
    .desabilitado .circulo--cheio {
      background: var(--cd-desativado-fundo);
      color: var(--cd-desativado-texto);
    }
    .contagem,
    .aviso {
      min-height: 1.4em;
      text-align: center;
    }
    .erro {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      max-width: 100%;
    }
    .teclado {
      display: grid;
      grid-template-columns: repeat(3, minmax(64px, 88px));
      gap: 8px;
      justify-content: center;
    }
    .tecla {
      min-width: 64px;
      min-height: 56px;
      border-radius: var(--cd-raio-m);
      border: 1px solid var(--cd-borda-forte);
      background: var(--cd-superficie);
      color: var(--cd-texto);
      font-family: var(--cd-fonte-titulo);
      font-size: 24px;
      font-weight: 600;
      line-height: 1;
    }
    .tecla:disabled {
      background: var(--cd-desativado-fundo);
      border-color: var(--cd-desativado-fundo);
      color: var(--cd-desativado-texto);
    }
    .tecla--apagar {
      font-size: 22px;
    }
    .olho {
      flex-shrink: 0;
    }
    @media (prefers-reduced-motion: no-preference) {
      .tremendo {
        animation: tremor ${DURACAO_TREMOR_MS}ms ease-in-out;
      }
      @keyframes tremor {
        0%,
        100% {
          transform: translateX(0);
        }
        20%,
        60% {
          transform: translateX(-6px);
        }
        40%,
        80% {
          transform: translateX(6px);
        }
      }
    }
  `,
  template: `
    <div class="linha">
      <div
        class="campo"
        [class.mostrando]="mostrar()"
        [class.desabilitado]="desabilitado()"
        [class.tremendo]="tremendo()"
        [attr.data-invalido]="!!erro()"
      >
        <input
          #campo
          [id]="uid"
          [attr.type]="mostrar() ? 'text' : 'password'"
          name="pin"
          inputmode="none"
          [attr.autocomplete]="autocomplete()"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          aria-label="PIN"
          [attr.aria-describedby]="descritoPorCampo()"
          [attr.aria-invalid]="erro() ? 'true' : null"
          [disabled]="desabilitado()"
          [value]="valor()"
          (input)="aoDigitar($event)"
          (keydown.enter)="aoEnter($event)"
        />
        @for (c of circulos(); track $index) {
          <span class="circulo" [class.circulo--cheio]="c !== null" aria-hidden="true">
            @if (mostrar() && c !== null) {
              {{ c }}
            }
          </span>
        }
      </div>
      <button
        type="button"
        class="cd-botao-icone olho"
        aria-label="Mostrar PIN"
        [attr.aria-pressed]="mostrar()"
        [attr.title]="mostrar() ? 'Esconder PIN' : 'Mostrar PIN'"
        [disabled]="desabilitado()"
        (click)="alternarMostrar()"
      >
        <cd-icone [nome]="mostrar() ? 'olho-riscado' : 'olho'" />
      </button>
    </div>

    <p class="cd-ajuda contagem" aria-live="polite">{{ contagem() }}</p>
    <p class="cd-ajuda aviso" aria-live="polite">{{ aviso() }}</p>

    @if (erro(); as texto) {
      <p class="cd-erro-campo erro" role="alert" [id]="uid + '-erro'">
        <cd-icone nome="info" [tamanho]="18" />
        <span>{{ texto }}</span>
      </p>
    }

    <div class="teclado" role="group" aria-label="Teclado numérico">
      @for (t of teclas; track t) {
        <button type="button" class="tecla" [disabled]="desabilitado()" (click)="digitar(t)">{{ t }}</button>
      }
      <span aria-hidden="true"></span>
      <button type="button" class="tecla" [disabled]="desabilitado()" (click)="digitar('0')">0</button>
      <button
        type="button"
        class="tecla tecla--apagar"
        aria-label="Apagar último número"
        [disabled]="desabilitado()"
        (click)="apagar()"
      >
        ⌫
      </button>
    </div>
  `,
})
export class TecladoPin {
  private readonly campo = viewChild.required<ElementRef<HTMLInputElement>>('campo');

  /** Só dígitos, no máximo 12. */
  readonly valor = model('');
  readonly desabilitado = input(false);
  /** Texto do erro (`role="alert"`); `null` sem erro. Cada novo erro treme o campo (sem `reduce`). */
  readonly erro = input<string | null>(null);
  /** `new-password` ao criar e trocar; `current-password` ao desbloquear. */
  readonly autocomplete = input<'new-password' | 'current-password'>('current-password');
  /** Id da regra mostrada pela tela ("De 6 a 12 números…"). */
  readonly descritoPor = input<string | null>(null);
  /** Enter no campo. */
  readonly enviar = output<void>();

  protected readonly uid = `cd-pin-${proximoId++}`;
  protected readonly teclas = TECLAS;
  protected readonly mostrar = signal(false);
  protected readonly aviso = signal('');
  protected readonly tremendo = signal(false);

  protected readonly circulos = computed(() => {
    const digitos = [...this.valor()];
    const total = Math.max(PIN_MIN, digitos.length);
    return Array.from({ length: total }, (_, i) => digitos[i] ?? null);
  });
  protected readonly contagem = computed(() => {
    const n = this.valor().length;
    if (n === 0) return '';
    return n === 1 ? '1 número' : `${n} números`;
  });
  protected readonly descritoPorCampo = computed(
    () => [this.descritoPor(), this.erro() ? `${this.uid}-erro` : null].filter(Boolean).join(' ') || null,
  );

  constructor() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
    effect(() => {
      if (!this.erro()) return;
      untracked(() => {
        clearTimeout(timer);
        this.tremendo.set(true);
        timer = setTimeout(() => this.tremendo.set(false), DURACAO_TREMOR_MS);
      });
    });
  }

  focar(): void {
    this.campo().nativeElement.focus();
  }

  /** Esvazia o campo, volta a esconder e tira o aviso de máximo. */
  limpar(): void {
    this.mostrar.set(false);
    this.aviso.set('');
    this.campo().nativeElement.value = '';
    this.valor.set('');
  }

  /** Volta a esconder o PIN (a tela chama ao enviar pelo botão). */
  esconder(): void {
    this.mostrar.set(false);
  }

  protected digitar(digito: string): void {
    if (this.desabilitado()) return;
    if (this.valor().length >= PIN_MAX) {
      this.aviso.set(TEXTO_PIN_MAXIMO);
      return;
    }
    this.mudar(this.valor() + digito);
  }

  protected apagar(): void {
    if (this.desabilitado()) return;
    this.mudar(this.valor().slice(0, -1));
  }

  protected aoDigitar(evento: Event): void {
    const el = evento.target as HTMLInputElement;
    const bruto = el.value;
    const limpo = limparPin(bruto);
    // O que passou do máximo não entra; o que não é número some calado.
    if (bruto.replace(/\D/g, '').length > PIN_MAX) {
      this.aviso.set(TEXTO_PIN_MAXIMO);
    } else if (limpo.length < PIN_MAX) {
      this.aviso.set('');
    }
    if (el.value !== limpo) el.value = limpo;
    this.valor.set(limpo);
  }

  protected aoEnter(evento: Event): void {
    evento.preventDefault();
    if (this.desabilitado()) return;
    this.mostrar.set(false);
    this.enviar.emit();
  }

  protected alternarMostrar(): void {
    this.mostrar.update((m) => !m);
  }

  private mudar(novo: string): void {
    if (novo.length < PIN_MAX) this.aviso.set('');
    this.valor.set(novo);
  }
}
