import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { PIN_MIN } from '@cartao/shared/models';
import { FocoDaTela } from '../../../core/foco-da-tela';
import { voltaValida } from '../../../core/terapeuta/guardas-terapeuta';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { Icone } from '../../../ui/icone';
import { TecladoPin } from '../../../ui/teclado-pin';

export const TEXTO_FALHA_AO_ABRIR = 'Não deu para abrir os dados do modo. Bloqueie e desbloqueie de novo.';

/** Tela do PIN: porta do modo, sem nome, contagem nem nada do que está guardado. */
@Component({
  selector: 'cd-desbloquear',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone, TecladoPin],
  templateUrl: './desbloquear.html',
  styleUrl: './desbloquear.scss',
})
export class DesbloquearPagina {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly router = inject(Router);
  private readonly foco = inject(FocoDaTela);
  private readonly injector = inject(Injector);
  private readonly teclado = viewChild.required(TecladoPin);

  /** `?volta=`: a tela do modo para onde ir depois do PIN. */
  readonly volta = input<string>();

  protected readonly pin = signal('');
  protected readonly abrindo = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly podeEnviar = computed(() => this.pin().length >= PIN_MIN && !this.abrindo());

  constructor() {
    afterNextRender(() => this.teclado().focar());
    // O modo foi apagado (em outra aba): não há o que desbloquear.
    effect(() => {
      if (this.sessao.estado() === 'inexistente') void this.router.navigateByUrl('/hoje', { replaceUrl: true });
    });
  }

  protected digitar(valor: string): void {
    this.pin.set(valor);
    if (valor) this.erro.set(null);
  }

  protected async desbloquear(): Promise<void> {
    if (!this.podeEnviar()) return;
    const pin = this.pin();
    this.teclado().esconder();
    this.erro.set(null);
    this.abrindo.set(true);
    try {
      const resultado = await this.sessao.desbloquear(pin);
      if (resultado.ok) {
        this.foco.focarTituloAoChegar();
        await this.router.navigateByUrl(voltaValida(this.volta()), { replaceUrl: true });
        return;
      }
      if (resultado.motivo === 'pin') this.erro.set('PIN incorreto.');
    } catch (erro) {
      console.error('Falha ao desbloquear o modo', erro);
      this.erro.set(TEXTO_FALHA_AO_ABRIR);
    }
    this.abrindo.set(false);
    this.teclado().limpar();
    // O campo só aceita foco depois de reabilitado.
    afterNextRender(() => this.teclado().focar(), { injector: this.injector });
  }
}
