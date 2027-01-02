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
import { Router } from '@angular/router';
import { TEXTO_PIN_OBVIO, validarPin } from '@cartao/shared/domain';
import { PIN_MIN } from '@cartao/shared/models';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { Avisos } from '../../../ui/avisos';
import { Cabecalho } from '../../../ui/cabecalho';
import { TecladoPin } from '../../../ui/teclado-pin';
import { TEXTO_PINS_DIFERENTES } from '../criar-pin/criar-pin';
import { ConfirmarPin } from '../confirmar-pin/confirmar-pin';

export const TEXTO_PIN_IGUAL = 'O PIN novo é igual ao atual. Escolha outro.';
export const TEXTO_PIN_TROCADO = 'PIN trocado.';
const TEXTO_TROCA_FALHOU = 'Não deu para trocar o PIN. O PIN antigo continua valendo.';
const TEXTO_PIN_MUDOU = 'PIN incorreto.';

type Passo = 'atual' | 'novo' | 'confirmar';
const NUMERO: Record<Passo, number> = { atual: 1, novo: 2, confirmar: 3 };

/** Trocar o PIN em 3 passos (RN21, RN22): só a chave é reembrulhada, os dados não mudam. */
@Component({
  selector: 'cd-trocar-pin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Cabecalho, ConfirmarPin, TecladoPin],
  template: `
    <main class="cd-tela">
      <cd-cabecalho titulo="Trocar PIN" voltarPara="/terapeuta/ajustes">Passo {{ numero() }} de 3</cd-cabecalho>

      @if (passo() === 'atual') {
        <cd-confirmar-pin [erroInicial]="erro()" (confirmado)="aoConfirmarAtual($event)" />
      } @else {
        <div class="cd-conteudo cd-conteudo--com-rodape">
          @if (passo() === 'novo') {
            <p id="instrucao-pin">Escolha o PIN novo (6 a 12 números).</p>
          } @else {
            <p id="instrucao-pin">Digite o PIN novo de novo.</p>
          }
          <cd-teclado-pin
            autocomplete="new-password"
            descritoPor="instrucao-pin"
            [valor]="pin()"
            [erro]="erro()"
            [desabilitado]="trocando()"
            (valorChange)="digitar($event)"
            (enviar)="passo() === 'novo' ? continuar() : trocar()"
          />
          @if (passo() === 'confirmar') {
            <p class="cd-ajuda">
              Backups que você já fez continuam abrindo com a senha de cada um. Trocar o PIN não muda essas senhas.
            </p>
          }
        </div>
        <div class="cd-rodape">
          <div class="cd-rodape__interno">
            @if (passo() === 'novo') {
              <button
                type="button"
                class="cd-botao cd-botao--primario cd-botao--largo"
                [disabled]="!completo()"
                (click)="continuar()"
              >
                Continuar
              </button>
            } @else {
              <button
                type="button"
                class="cd-botao cd-botao--primario cd-botao--largo"
                [disabled]="!completo() || trocando()"
                [attr.aria-busy]="trocando()"
                (click)="trocar()"
              >
                {{ trocando() ? 'Trocando o PIN…' : 'Trocar PIN' }}
              </button>
            }
          </div>
        </div>
      }
    </main>
  `,
})
export class TrocarPinPagina {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly router = inject(Router);
  private readonly avisos = inject(Avisos);
  private readonly injector = inject(Injector);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly teclado = viewChild(TecladoPin);

  protected readonly passo = signal<Passo>('atual');
  protected readonly numero = computed(() => NUMERO[this.passo()]);
  protected readonly pin = signal('');
  protected readonly erro = signal<string | null>(null);
  protected readonly trocando = signal(false);
  protected readonly completo = computed(() => this.pin().length >= PIN_MIN);

  /** Só na memória desta tela, que é destruída ao sair ou bloquear. */
  private atual = '';
  private novo = '';

  constructor() {
    this.focarTitulo();
  }

  protected digitar(valor: string): void {
    this.pin.set(valor);
    if (valor) this.erro.set(null);
  }

  protected aoConfirmarAtual(pin: string): void {
    this.atual = pin;
    this.irPara('novo');
  }

  protected continuar(): void {
    if (!this.completo()) return;
    const pin = this.pin();
    const recusa = validarPin(pin) ? TEXTO_PIN_OBVIO : pin === this.atual ? TEXTO_PIN_IGUAL : null;
    if (recusa) {
      this.erro.set(recusa);
      this.pin.set('');
      this.teclado()?.limpar();
      this.teclado()?.focar();
      return;
    }
    this.novo = pin;
    this.irPara('confirmar');
  }

  protected async trocar(): Promise<void> {
    if (!this.completo() || this.trocando()) return;
    this.teclado()?.esconder();
    if (this.pin() !== this.novo) {
      this.novo = '';
      this.irPara('novo', TEXTO_PINS_DIFERENTES);
      return;
    }
    this.trocando.set(true);
    try {
      const resultado = await this.sessao.trocarPin(this.atual, this.novo);
      if (resultado.ok) {
        this.avisos.info(TEXTO_PIN_TROCADO);
        await this.router.navigateByUrl('/terapeuta/ajustes', { replaceUrl: true });
        return;
      }
      // O PIN atual mudou em outra aba (ou há pausa): recomeça do passo 1.
      this.atual = this.novo = '';
      this.irPara('atual', resultado.motivo === 'pin' ? TEXTO_PIN_MUDOU : null);
    } catch (erro) {
      this.erro.set(erro instanceof Error && erro.name === 'ErroDeValidacao' ? erro.message : TEXTO_TROCA_FALHOU);
      this.pin.set('');
      this.teclado()?.limpar();
    }
    this.trocando.set(false);
  }

  private irPara(passo: Passo, erro: string | null = null): void {
    this.trocando.set(false);
    this.pin.set('');
    this.erro.set(erro);
    this.passo.set(passo);
    this.focarTitulo();
  }

  private focarTitulo(): void {
    afterNextRender(() => this.elemento.nativeElement.querySelector<HTMLElement>('h1')?.focus(), {
      injector: this.injector,
    });
  }
}
