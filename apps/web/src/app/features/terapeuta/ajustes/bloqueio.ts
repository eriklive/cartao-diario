import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal } from '@angular/core';
import type { ConfigBloqueio } from '@cartao/shared/models';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { Avisos } from '../../../ui/avisos';
import { Cabecalho } from '../../../ui/cabecalho';
import { DESTINOS_TERAPEUTA } from '../../../ui/menu-principal';
import { BotaoBloquear } from '../botao-bloquear';
import { OPCOES_AO_SAIR, OPCOES_SEM_USO } from './textos';

export const TEXTO_BLOQUEIO_SALVO = 'Salvo.';
export const TEXTO_BLOQUEIO_FALHOU = 'Não deu para salvar a mudança. Tente de novo.';

@Component({
  selector: 'cd-bloqueio-automatico',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotaoBloquear, Cabecalho],
  styles: `
    legend {
      margin-bottom: 8px;
    }
    label {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 52px;
      padding: 8px 16px;
      cursor: pointer;
    }
    label + label {
      border-top: 1px solid var(--cd-divisor);
    }
    input {
      width: 22px;
      height: 22px;
      flex-shrink: 0;
      accent-color: var(--cd-primaria);
    }
  `,
  template: `
    <main class="cd-tela">
      <cd-cabecalho
        titulo="Bloqueio automático"
        selo="Modo terapeuta"
        voltarPara="/terapeuta/ajustes"
        [menu]="true"
        [destinosMenu]="destinos"
      >
        <cd-botao-bloquear cdAcoes />
      </cd-cabecalho>

      <div class="cd-conteudo">
        <fieldset>
          <legend class="cd-rotulo-secao">Ao sair do app</legend>
          <div class="cd-lista">
            @for (o of opcoesAoSair; track o.valor) {
              <label>
                <input
                  type="radio"
                  name="ao-sair"
                  [value]="o.valor"
                  [checked]="config().aoSairMs === o.valor"
                  (change)="salvar({ aoSairMs: o.valor })"
                />
                <span>{{ o.rotulo }}</span>
              </label>
            }
          </div>
        </fieldset>
        <fieldset>
          <legend class="cd-rotulo-secao">Sem uso, com o app aberto</legend>
          <div class="cd-lista">
            @for (o of opcoesSemUso; track o.valor) {
              <label>
                <input
                  type="radio"
                  name="sem-uso"
                  [value]="o.valor"
                  [checked]="config().semUsoMs === o.valor"
                  (change)="salvar({ semUsoMs: o.valor })"
                />
                <span>{{ o.rotulo }}</span>
              </label>
            }
          </div>
        </fieldset>
        <p class="cd-ajuda">O app também bloqueia ao recarregar, ao fechar e ao ir para o seu diário.</p>
      </div>
    </main>
  `,
})
export class BloqueioAutomaticoPagina {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly avisos = inject(Avisos);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly destinos = DESTINOS_TERAPEUTA;
  protected readonly opcoesAoSair = OPCOES_AO_SAIR;
  protected readonly opcoesSemUso = OPCOES_SEM_USO;
  /** A escolha aparece já marcada enquanto grava; se falhar, volta à que está valendo. */
  private readonly escolha = signal<ConfigBloqueio | null>(null);
  protected readonly config = computed(() => this.escolha() ?? this.sessao.bloqueio());

  protected async salvar(mudanca: Partial<ConfigBloqueio>): Promise<void> {
    const nova = { ...this.config(), ...mudanca };
    this.escolha.set(nova);
    try {
      await this.sessao.definirBloqueio(nova);
      this.avisos.info(TEXTO_BLOQUEIO_SALVO);
    } catch (erro) {
      console.error('Falha ao gravar o bloqueio automático', erro);
      this.avisos.erro(TEXTO_BLOQUEIO_FALHOU);
      this.remarcar();
    }
    this.escolha.set(null);
  }

  /** O toque já marcou o rádio no DOM; se a tela não redesenhou no meio, o binding não o desmarca. */
  private remarcar(): void {
    const valendo = this.sessao.bloqueio();
    for (const radio of this.elemento.nativeElement.querySelectorAll('input')) {
      radio.checked = radio.value === String(radio.name === 'ao-sair' ? valendo.aoSairMs : valendo.semUsoMs);
    }
  }
}
