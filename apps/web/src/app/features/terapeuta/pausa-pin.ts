import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injectable,
  computed,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { estadoTentativas, normalizarTentativas, textoPausa } from '@cartao/shared/domain';
import type { Tentativas } from '@cartao/shared/models';
import { Relogio } from '../../core/relogio';
import { SessaoTerapeuta } from '../../core/terapeuta/sessao-terapeuta';

export const TEXTO_FIM_DA_PAUSA = 'Você pode tentar de novo agora.';

/**
 * Pausa por PIN errado, para qualquer tela que peça o PIN (tela do PIN e
 * `ConfirmarPin`). O contador é um só, no banco do modo. Cada tela fornece a
 * sua instância em `providers`.
 */
@Injectable()
export class PausaDoPin {
  private readonly relogio = inject(Relogio);
  private readonly sessao = inject(SessaoTerapeuta);

  /** Registro das tentativas enquanto há pausa; o tempo que falta vem do relógio do aparelho. */
  private readonly pausa = signal<Tentativas | null>(null);
  private readonly agora = signal(0);
  private intervalo: ReturnType<typeof setInterval> | undefined;

  /** Chamado quando a pausa acaba. */
  aoAcabar: () => void = () => undefined;

  readonly restanteMs = computed(() => {
    const t = this.pausa();
    return t ? estadoTentativas(t, new Date(this.agora())).restanteMs : 0;
  });
  readonly emPausa = computed(() => this.restanteMs() > 0);
  readonly relogioDaPausa = computed(() => textoPausa(this.restanteMs()));
  private readonly minutos = computed(() => Math.ceil(this.restanteMs() / 60_000));
  /** Para o leitor de tela: só muda quando vira o minuto, não a cada segundo. */
  readonly textoAcessivel = computed(() => {
    this.minutos();
    const tempo = untracked(this.relogioDaPausa);
    return `Muitas tentativas seguidas. Você pode tentar de novo em ${tempo}. Nada foi apagado.`;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.intervalo));
  }

  /** `true` se há pausa em curso nestas tentativas. */
  entrar(tentativas: Tentativas): boolean {
    this.agora.set(this.relogio.agora().getTime());
    this.pausa.set(tentativas);
    if (!this.emPausa()) {
      this.pausa.set(null);
      return false;
    }
    clearInterval(this.intervalo);
    this.intervalo = setInterval(() => this.passarSegundo(), 1000);
    return true;
  }

  private passarSegundo(): void {
    const agora = this.relogio.agora();
    const atual = this.pausa();
    // O relógio voltou: grava o fim corrigido, senão a pausa duraria o tempo que ele voltou.
    if (atual && normalizarTentativas(atual, agora) !== atual) {
      void this.sessao.tentativas().then((t) => this.pausa.update((p) => p && t));
    }
    this.agora.set(agora.getTime());
    if (this.emPausa()) return;
    clearInterval(this.intervalo);
    this.pausa.set(null);
    this.aoAcabar();
  }
}

/** Cartão da pausa, com o relógio. Recebe o foco quando a pausa começa. */
@Component({
  selector: 'cd-aviso-pausa',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      align-self: stretch;
    }
    .relogio {
      font-family: var(--cd-fonte-titulo);
      font-size: 32px;
      font-weight: 700;
    }
  `,
  template: `
    <div class="cd-aviso pausa" tabindex="-1">
      <p class="cd-visualmente-oculto" role="alert">{{ pausa.textoAcessivel() }}</p>
      <div aria-hidden="true">
        <p>Muitas tentativas seguidas.</p>
        <p>Você pode tentar de novo em</p>
        <p class="relogio">{{ pausa.relogioDaPausa() }}</p>
        <p>Nada foi apagado.</p>
      </div>
    </div>
  `,
})
export class AvisoPausa {
  protected readonly pausa = inject(PausaDoPin);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  focar(): void {
    this.elemento.nativeElement.querySelector<HTMLElement>('.pausa')?.focus();
  }
}
