import { DOCUMENT } from '@angular/common';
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
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { estadoTentativas, normalizarTentativas, textoPausa, textoPinIncorreto } from '@cartao/shared/domain';
import { PIN_MIN, type Tentativas } from '@cartao/shared/models';
import { CartaoStore } from '../../../core/dados/cartao-store';
import { FocoDaTela } from '../../../core/foco-da-tela';
import { Relogio } from '../../../core/relogio';
import { voltaValida } from '../../../core/terapeuta/guardas-terapeuta';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { ApoioCvv } from '../../../ui/apoio';
import { Icone } from '../../../ui/icone';
import { TecladoPin } from '../../../ui/teclado-pin';

export const TEXTO_FALHA_AO_ABRIR = 'Não deu para abrir os dados do modo. Bloqueie e desbloqueie de novo.';
export const TEXTO_FIM_DA_PAUSA = 'Você pode tentar de novo agora.';

/** Tela do PIN: porta do modo, sem nome, contagem nem nada do que está guardado. */
@Component({
  selector: 'cd-desbloquear',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ApoioCvv, Icone, RouterLink, TecladoPin],
  templateUrl: './desbloquear.html',
  styleUrl: './desbloquear.scss',
})
export class DesbloquearPagina {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly router = inject(Router);
  private readonly foco = inject(FocoDaTela);
  private readonly injector = inject(Injector);
  private readonly relogio = inject(Relogio);
  private readonly teclado = viewChild.required(TecladoPin);
  private readonly avisoPausa = viewChild<ElementRef<HTMLElement>>('avisoPausa');

  /** `?volta=`: a tela do modo para onde ir depois do PIN. */
  readonly volta = input<string>();

  protected readonly temDiario = inject(CartaoStore).configurado;
  protected readonly pin = signal('');
  protected readonly abrindo = signal(false);
  protected readonly erro = signal<string | null>(null);
  /** Anúncio do fim da pausa. */
  protected readonly liberado = signal('');

  /** Registro das tentativas enquanto há pausa; o tempo que falta vem do relógio do aparelho. */
  private readonly pausa = signal<Tentativas | null>(null);
  private readonly agora = signal(0);
  private intervalo: ReturnType<typeof setInterval> | undefined;
  private abriu = false;

  protected readonly restanteMs = computed(() => {
    const t = this.pausa();
    return t ? estadoTentativas(t, new Date(this.agora())).restanteMs : 0;
  });
  protected readonly emPausa = computed(() => this.restanteMs() > 0);
  protected readonly relogioDaPausa = computed(() => textoPausa(this.restanteMs()));
  private readonly minutos = computed(() => Math.ceil(this.restanteMs() / 60_000));
  /** Para o leitor de tela: só muda quando vira o minuto, não a cada segundo. */
  protected readonly textoAcessivel = computed(() => {
    this.minutos();
    const tempo = untracked(this.relogioDaPausa);
    return `Muitas tentativas seguidas. Você pode tentar de novo em ${tempo}. Nada foi apagado.`;
  });
  protected readonly podeEnviar = computed(() => this.pin().length >= PIN_MIN && !this.abrindo() && !this.emPausa());

  constructor() {
    const documento = inject(DOCUMENT);
    // Saiu do app durante "Abrindo…": a tentativa é descartada e a tela do PIN fica.
    const aoEsconder = () => {
      if (documento.visibilityState === 'hidden' && this.abrindo()) this.sessao.bloquear('ausencia');
    };
    documento.addEventListener('visibilitychange', aoEsconder);
    inject(DestroyRef).onDestroy(() => {
      documento.removeEventListener('visibilitychange', aoEsconder);
      // "Voltar" durante "Abrindo…": sem isto o modo abriria sozinho depois e puxaria a pessoa de volta.
      if (this.abrindo() && !this.abriu) this.sessao.bloquear('ausencia');
      clearInterval(this.intervalo);
    });
    afterNextRender(() => this.teclado().focar());
    // A pausa em curso sobrevive a recarregar e fechar o app.
    void this.sessao.tentativas().then((t) => this.entrarEmPausa(t));
    // O modo foi apagado (em outra aba): não há o que desbloquear.
    effect(() => {
      if (this.sessao.estado() === 'inexistente') void this.router.navigateByUrl('/hoje', { replaceUrl: true });
    });
  }

  protected digitar(valor: string): void {
    this.pin.set(valor);
    if (valor) {
      this.erro.set(null);
      this.liberado.set('');
    }
  }

  protected irParaDiario(): void {
    this.sessao.bloquear('diario');
  }

  protected async desbloquear(): Promise<void> {
    if (!this.podeEnviar()) return;
    const pin = this.pin();
    this.teclado().esconder();
    this.erro.set(null);
    this.liberado.set('');
    this.abrindo.set(true);
    let pausa: Tentativas | null = null;
    try {
      const resultado = await this.sessao.desbloquear(pin);
      if (resultado.ok) {
        this.abriu = true;
        this.foco.focarTituloAoChegar();
        await this.router.navigateByUrl(voltaValida(this.volta()), { replaceUrl: true });
        return;
      }
      if (resultado.motivo !== 'cancelado') {
        const estado = estadoTentativas(resultado.tentativas, this.relogio.agora());
        if (estado.emPausa) pausa = resultado.tentativas;
        if (resultado.motivo === 'pin') {
          // Do 5º erro em diante, a pausa é mostrada ao lado; antes, quantas faltam para ela.
          this.erro.set(estado.emPausa ? 'PIN incorreto.' : textoPinIncorreto(estado.faltamAntesDaPausa));
        }
      }
    } catch (erro) {
      console.error('Falha ao desbloquear o modo', erro);
      this.erro.set(TEXTO_FALHA_AO_ABRIR);
    }
    this.abrindo.set(false);
    this.teclado().limpar();
    if (pausa) this.entrarEmPausa(pausa);
    // O campo só aceita foco depois de reabilitado.
    else afterNextRender(() => this.teclado().focar(), { injector: this.injector });
  }

  private entrarEmPausa(tentativas: Tentativas): void {
    this.agora.set(this.relogio.agora().getTime());
    this.pausa.set(tentativas);
    if (!this.emPausa()) {
      this.pausa.set(null);
      return;
    }
    this.teclado().limpar();
    clearInterval(this.intervalo);
    this.intervalo = setInterval(() => this.passarSegundo(), 1000);
    afterNextRender(() => this.avisoPausa()?.nativeElement.focus(), { injector: this.injector });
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
    this.erro.set(null);
    this.liberado.set(TEXTO_FIM_DA_PAUSA);
    afterNextRender(() => this.teclado().focar(), { injector: this.injector });
  }
}
