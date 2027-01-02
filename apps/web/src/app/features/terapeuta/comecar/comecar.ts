import { DOCUMENT, Location } from '@angular/common';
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
import { ModoJaExiste } from '../../../core/terapeuta/cofre-terapeuta';
import { FocoDaTela } from '../../../core/foco-da-tela';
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
 * Ativação do modo. Por enquanto só o passo 2 (criar o PIN); "Sobre" e "Nome"
 * são da #54. Nada é gravado antes de "Criar PIN".
 */
@Component({
  selector: 'cd-comecar-terapeuta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone, TecladoPin],
  templateUrl: './comecar.html',
  styleUrl: './comecar.scss',
})
export class ComecarPagina {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly documento = inject(DOCUMENT);
  private readonly foco = inject(FocoDaTela);
  private readonly injector = inject(Injector);
  private readonly teclado = viewChild(TecladoPin);
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');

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
    afterNextRender(() => this.titulo()?.nativeElement.focus());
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
      await this.sessao.criar(this.pin());
    } catch (erro) {
      // Criado em outra aba enquanto esta preenchia: o caminho é digitar o PIN.
      if (erro instanceof ModoJaExiste) {
        await this.router.navigateByUrl('/terapeuta/desbloquear', { replaceUrl: true });
        return;
      }
      this.criando.set(false);
      this.erro.set(erro instanceof Error ? erro.message : 'Não foi possível criar o PIN. Tente de novo.');
      afterNextRender(() => this.teclado()?.focar(), { injector: this.injector });
      return;
    }
    this.escolhido = '';
    this.foco.focarTituloAoChegar();
    await this.router.navigateByUrl('/terapeuta', { replaceUrl: true });
  }

  protected voltar(): void {
    if (this.passo() === 'confirmar') {
      this.escolhido = '';
      this.erro.set(null);
      this.irPara('escolher');
      return;
    }
    const estado = this.documento.defaultView?.history.state as { navigationId?: number } | null;
    if ((estado?.navigationId ?? 0) > 1) this.location.back();
    else void this.router.navigateByUrl('/hoje', { replaceUrl: true });
  }

  private irPara(passo: 'escolher' | 'confirmar'): void {
    this.pin.set('');
    this.passo.set(passo);
    afterNextRender(() => this.titulo()?.nativeElement.focus(), { injector: this.injector });
  }
}
