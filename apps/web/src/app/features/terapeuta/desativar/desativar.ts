import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CartaoStore } from '../../../core/dados/cartao-store';
import { PacientesStore } from '../../../core/terapeuta/pacientes';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { Avisos } from '../../../ui/avisos';
import { Cabecalho } from '../../../ui/cabecalho';
import { Dialogo } from '../../../ui/dialogo';
import { ConfirmarPin } from '../confirmar-pin/confirmar-pin';

export const TEXTO_MODO_DESATIVADO = 'Modo terapeuta desativado. Os dados dele foram apagados deste aparelho.';
export const TEXTO_DESATIVAR_FALHOU = 'Não deu para apagar agora. Nada foi alterado. Tente de novo.';

/** O que a pessoa perde, com a contagem de fichas (ativas e encerradas). */
export function textoDoQueSeApaga(pacientes: number): string {
  const oQue = !pacientes
    ? 'Isso apaga deste aparelho o modo terapeuta e o que há nele.'
    : `Isso apaga deste aparelho os dados de ${pacientes === 1 ? '1 paciente' : `${pacientes} pacientes`}: fichas e contatos.`;
  return `${oQue} Não dá para desfazer. Faça um backup cifrado antes se for precisar deles.`;
}

/** Desativar o modo (RN8): PIN atual, confirmação e apaga só o banco do modo. */
@Component({
  selector: 'cd-desativar-modo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Cabecalho, ConfirmarPin, Dialogo, RouterLink],
  template: `
    <main class="cd-tela">
      <cd-cabecalho
        titulo="Confirme com o PIN"
        selo="Modo terapeuta"
        voltarPara="/terapeuta/ajustes"
        [voltarNoHistorico]="true"
      />
      @if (!pinConferido()) {
        <cd-confirmar-pin
          instrucao="Digite o PIN atual para desativar o modo terapeuta."
          (confirmado)="pinConferido.set(true); perguntando.set(true)"
        />
      } @else {
        <div class="cd-conteudo">
          <p>PIN conferido.</p>
          <button
            type="button"
            class="cd-botao cd-botao--perigo"
            [disabled]="apagando()"
            (click)="perguntando.set(true)"
          >
            Desativar modo terapeuta
          </button>
        </div>
      }
      <cd-dialogo
        [aberto]="perguntando()"
        titulo="Desativar o modo terapeuta?"
        [mensagem]="mensagem()"
        rotuloConfirmar="Desativar e apagar"
        [perigoso]="true"
        (cancelar)="cancelar()"
        (confirmar)="desativar()"
      >
        <a class="cd-botao cd-botao--texto" routerLink="/terapeuta/ajustes/backup">Fazer backup antes</a>
      </cd-dialogo>
    </main>
  `,
})
export class DesativarModoPagina {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly pacientes = inject(PacientesStore);
  private readonly router = inject(Router);
  private readonly avisos = inject(Avisos);
  private readonly temDiario = inject(CartaoStore).configurado;

  protected readonly pinConferido = signal(false);
  protected readonly perguntando = signal(false);
  protected readonly apagando = signal(false);
  protected readonly mensagem = computed(() => textoDoQueSeApaga(this.pacientes.pacientes().length));

  protected cancelar(): void {
    this.perguntando.set(false);
    void this.router.navigateByUrl('/terapeuta/ajustes', { replaceUrl: true });
  }

  protected async desativar(): Promise<void> {
    if (!this.pinConferido() || this.apagando()) return;
    this.apagando.set(true);
    this.perguntando.set(false);
    try {
      await this.sessao.apagarModo();
    } catch (erro) {
      console.error('Falha ao desativar o modo', erro);
      this.apagando.set(false);
      this.avisos.erro(TEXTO_DESATIVAR_FALHOU);
      return;
    }
    this.avisos.info(TEXTO_MODO_DESATIVADO);
    await this.router.navigateByUrl(this.temDiario() ? '/hoje' : '/boas-vindas', { replaceUrl: true });
  }
}
