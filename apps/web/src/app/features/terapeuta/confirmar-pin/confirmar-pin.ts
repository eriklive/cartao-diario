import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { estadoTentativas, textoPinIncorreto } from '@cartao/shared/domain';
import { PIN_MIN, type Tentativas } from '@cartao/shared/models';
import { Relogio } from '../../../core/relogio';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { TecladoPin } from '../../../ui/teclado-pin';
import { AvisoPausa, PausaDoPin, TEXTO_FIM_DA_PAUSA } from '../pausa-pin';

export const TEXTO_PIN_NAO_CONFERIDO = 'Não deu para conferir o PIN. Tente de novo.';

/**
 * "Digite o PIN atual.": conferido no cofre, com o mesmo contador e a mesma
 * pausa da tela do PIN. Usado na troca de PIN e, na #54, para desativar o modo.
 */
@Component({
  selector: 'cd-confirmar-pin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoPausa, TecladoPin],
  providers: [PausaDoPin],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      flex: 1;
    }
  `,
  template: `
    <div class="cd-conteudo cd-conteudo--com-rodape">
      <p id="instrucao-pin-atual">{{ instrucao() }}</p>
      @if (emPausa()) {
        <cd-aviso-pausa />
      }
      <p class="cd-ajuda" aria-live="polite">{{ liberado() }}</p>
      <cd-teclado-pin
        descritoPor="instrucao-pin-atual"
        [valor]="pin()"
        [erro]="erro()"
        [desabilitado]="conferindo() || emPausa()"
        (valorChange)="digitar($event)"
        (enviar)="conferir()"
      />
    </div>
    <div class="cd-rodape">
      <div class="cd-rodape__interno">
        <button
          type="button"
          class="cd-botao cd-botao--primario cd-botao--largo"
          [disabled]="!podeConferir()"
          [attr.aria-busy]="conferindo()"
          (click)="conferir()"
        >
          Continuar
        </button>
      </div>
    </div>
  `,
})
export class ConfirmarPin {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly relogio = inject(Relogio);
  private readonly injector = inject(Injector);
  private readonly pausa = inject(PausaDoPin);
  private readonly teclado = viewChild.required(TecladoPin);
  private readonly avisoPausa = viewChild(AvisoPausa);

  readonly instrucao = input('Digite o PIN atual.');
  /** Erro vindo de fora (ex.: o PIN mudou em outra aba antes de concluir). */
  readonly erroInicial = input<string | null>(null);
  /** O PIN conferido, para quem precisa usá-lo em seguida. Não guarde além do fluxo. */
  readonly confirmado = output<string>();

  protected readonly pin = signal('');
  protected readonly conferindo = signal(false);
  private readonly erroDigitado = signal<string | null | undefined>(undefined);
  protected readonly erro = computed(() => {
    const atual = this.erroDigitado();
    return atual === undefined ? this.erroInicial() : atual;
  });
  protected readonly liberado = signal('');
  protected readonly emPausa = this.pausa.emPausa;
  protected readonly podeConferir = computed(
    () => this.pin().length >= PIN_MIN && !this.conferindo() && !this.emPausa(),
  );

  constructor() {
    this.pausa.aoAcabar = () => {
      this.erroDigitado.set(null);
      this.liberado.set(TEXTO_FIM_DA_PAUSA);
      this.focarTeclado();
    };
    // A pausa em curso vale aqui também.
    void this.sessao.tentativas().then((t) => this.entrarEmPausa(t));
  }

  protected digitar(valor: string): void {
    this.pin.set(valor);
    if (valor) {
      this.erroDigitado.set(null);
      this.liberado.set('');
    }
  }

  protected async conferir(): Promise<void> {
    if (!this.podeConferir()) return;
    const pin = this.pin();
    this.teclado().esconder();
    this.erroDigitado.set(null);
    this.liberado.set('');
    this.conferindo.set(true);
    let pausa: Tentativas | null = null;
    try {
      const resultado = await this.sessao.conferirPin(pin);
      if (resultado.ok) {
        this.confirmado.emit(pin);
        return;
      }
      if (resultado.motivo !== 'cancelado') {
        const estado = estadoTentativas(resultado.tentativas, this.relogio.agora());
        if (estado.emPausa) pausa = resultado.tentativas;
        if (resultado.motivo === 'pin') {
          this.erroDigitado.set(estado.emPausa ? 'PIN incorreto.' : textoPinIncorreto(estado.faltamAntesDaPausa));
        }
      }
    } catch (erro) {
      console.error('Falha ao conferir o PIN', erro);
      this.erroDigitado.set(TEXTO_PIN_NAO_CONFERIDO);
    }
    this.conferindo.set(false);
    this.pin.set('');
    this.teclado().limpar();
    if (pausa) this.entrarEmPausa(pausa);
    else this.focarTeclado();
  }

  private entrarEmPausa(tentativas: Tentativas): void {
    if (!this.pausa.entrar(tentativas)) return;
    this.teclado().limpar();
    afterNextRender(() => this.avisoPausa()?.focar(), { injector: this.injector });
  }

  private focarTeclado(): void {
    // O campo só aceita foco depois de reabilitado.
    afterNextRender(() => this.teclado().focar(), { injector: this.injector });
  }
}
