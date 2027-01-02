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
  viewChild,
} from '@angular/core';
import { TEXTO_PIN_OBVIO, validarPin } from '@cartao/shared/domain';
import { PIN_MIN } from '@cartao/shared/models';
import { SessaoTerapeuta, type Suporte } from '../../../core/terapeuta/sessao-terapeuta';
import { Icone } from '../../../ui/icone';
import { TecladoPin } from '../../../ui/teclado-pin';

export const TEXTO_PINS_DIFERENTES = 'Os dois PINs não são iguais. Escolha o PIN de novo.';

export const TEXTOS_SEM_SUPORTE: Record<Exclude<Suporte, 'ok'>, string> = {
  'sem-protecao':
    'Este navegador não tem a proteção necessária para o modo terapeuta. Atualize o navegador ou use o Chrome, o Safari ou o Firefox mais recentes.',
  'sem-armazenamento':
    'Este navegador não está deixando o app guardar dados (pode ser uma janela anônima). Abra o app numa janela normal.',
};

/**
 * Escolher e confirmar um PIN novo (ativação e restauração). Quem usa decide o
 * que gravar: nada é gravado antes de "Criar PIN".
 */
@Component({
  selector: 'cd-criar-pin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone, TecladoPin],
  templateUrl: './criar-pin.html',
  styleUrl: './criar-pin.scss',
})
export class CriarPin {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly injector = inject(Injector);
  private readonly teclado = viewChild(TecladoPin);
  private readonly tituloDoPasso = viewChild<ElementRef<HTMLElement>>('tituloDoPasso');

  /** Título do primeiro passo. */
  readonly titulo = input('Crie um PIN');
  /** Mostra os pontos do passo 2 de 3 da ativação. */
  readonly pontos = input(false);
  /** Grava o que for preciso com o PIN confirmado; a mensagem do erro lançado aparece na tela. */
  readonly salvar = input.required<(pin: string) => Promise<void>>();
  /** "Voltar" no primeiro passo. */
  readonly sair = output<void>();

  protected readonly passo = signal<'escolher' | 'confirmar'>('escolher');
  protected readonly pin = signal('');
  protected readonly entendi = signal(false);
  protected readonly criando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly suporte = signal<Suporte>('ok');
  protected readonly semSuporte = computed(() => {
    const s = this.suporte();
    return s === 'ok' ? null : TEXTOS_SEM_SUPORTE[s];
  });
  protected readonly completo = computed(() => this.pin().length >= PIN_MIN);
  protected readonly podeCriar = computed(() => this.completo() && this.entendi() && !this.criando());

  /** PIN escolhido no passo 2a; só na memória desta tela. */
  private escolhido = '';

  constructor() {
    void this.sessao.suporteDisponivel().then((s) => this.suporte.set(s));
    afterNextRender(() => this.tituloDoPasso()?.nativeElement.focus());
  }

  protected digitar(valor: string): void {
    this.pin.set(valor);
    if (valor) this.erro.set(null);
  }

  protected continuar(): void {
    if (!this.completo()) return;
    this.teclado()?.esconder();
    if (validarPin(this.pin())) {
      this.erro.set(TEXTO_PIN_OBVIO);
      this.teclado()?.limpar();
      this.teclado()?.focar();
      return;
    }
    this.escolhido = this.pin();
    this.erro.set(null);
    this.irPara('confirmar');
  }

  protected async criar(): Promise<void> {
    if (!this.podeCriar()) return;
    this.teclado()?.esconder();
    if (this.pin() !== this.escolhido) {
      this.escolhido = '';
      this.erro.set(TEXTO_PINS_DIFERENTES);
      this.irPara('escolher');
      return;
    }
    this.erro.set(null);
    this.criando.set(true);
    try {
      await this.salvar()(this.pin());
    } catch (erro) {
      this.criando.set(false);
      this.erro.set(erro instanceof Error ? erro.message : 'Não foi possível criar o PIN. Tente de novo.');
      afterNextRender(() => this.teclado()?.focar(), { injector: this.injector });
      return;
    }
    this.escolhido = '';
  }

  protected voltar(): void {
    if (this.passo() === 'confirmar') {
      this.escolhido = '';
      this.erro.set(null);
      this.irPara('escolher');
      return;
    }
    this.sair.emit();
  }

  private irPara(passo: 'escolher' | 'confirmar'): void {
    this.pin.set('');
    this.passo.set(passo);
    afterNextRender(() => this.tituloDoPasso()?.nativeElement.focus(), { injector: this.injector });
  }
}
