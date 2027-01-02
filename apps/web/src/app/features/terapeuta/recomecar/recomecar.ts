import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { Avisos } from '../../../ui/avisos';
import { Cabecalho } from '../../../ui/cabecalho';
import { Icone } from '../../../ui/icone';

export const TEXTO_MODO_APAGADO = 'Os dados do modo foram apagados. Seu diário pessoal continua igual.';
export const TEXTO_APAGAR_FALHOU = 'Não deu para apagar agora. Nada foi alterado. Tente de novo.';

/** "apagar" em qualquer caixa, sem contar espaços nas pontas. */
export function confirmaApagar(texto: string): boolean {
  return texto.trim().toUpperCase() === 'APAGAR';
}

/** Apaga o modo inteiro, tentativas incluídas (RN23). O diário pessoal fica. */
@Component({
  selector: 'cd-recomecar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Cabecalho, Icone, RouterLink],
  styles: `
    .aviso {
      display: flex;
      gap: 10px;
    }
    .cd-rodape__interno {
      flex-direction: column;
      gap: 4px;
    }
    .cd-conteudo {
      padding-bottom: 160px;
    }
  `,
  template: `
    <main class="cd-tela">
      <cd-cabecalho titulo="Recomeçar o modo" voltarPara="/terapeuta/esqueci-pin" />
      <div class="cd-conteudo">
        <div class="cd-aviso cd-aviso--alerta aviso">
          <cd-icone nome="alerta" [tamanho]="18" />
          <p>
            Isto apaga deste celular todos os dados do modo terapeuta: pacientes, cartões recebidos, comentários e
            anotações de sessão. Não dá para desfazer.
          </p>
        </div>
        <p>
          A guarda dos registros é sua (se você é psicóloga(o), o CFP pede no mínimo 5 anos). Se tiver um backup,
          prefira restaurar.
        </p>
        <p>Seu diário pessoal não é apagado.</p>
        <label class="cd-rotulo-campo" for="confirmacao">Para confirmar, digite APAGAR</label>
        <input
          id="confirmacao"
          class="cd-campo"
          type="text"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          [value]="texto()"
          [disabled]="apagando()"
          (input)="texto.set($any($event.target).value)"
          (keydown.enter)="apagar()"
        />
      </div>
      <div class="cd-rodape">
        <div class="cd-rodape__interno">
          <button
            type="button"
            class="cd-botao cd-botao--perigo cd-botao--largo"
            [disabled]="!confirmado() || apagando()"
            [attr.aria-busy]="apagando()"
            (click)="apagar()"
          >
            {{ apagando() ? 'Apagando…' : 'Apagar dados do modo' }}
          </button>
          <a class="cd-botao cd-botao--texto" routerLink="/terapeuta/esqueci-pin">Cancelar</a>
        </div>
      </div>
    </main>
  `,
})
export class RecomecarPagina {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly router = inject(Router);
  private readonly avisos = inject(Avisos);

  protected readonly texto = signal('');
  protected readonly apagando = signal(false);
  protected readonly confirmado = computed(() => confirmaApagar(this.texto()));

  protected async apagar(): Promise<void> {
    if (!this.confirmado() || this.apagando()) return;
    this.apagando.set(true);
    try {
      await this.sessao.apagarModo();
    } catch (erro) {
      console.error('Falha ao apagar o modo', erro);
      this.apagando.set(false);
      this.avisos.erro(TEXTO_APAGAR_FALHOU);
      return;
    }
    this.avisos.info(TEXTO_MODO_APAGADO);
    await this.router.navigateByUrl('/terapeuta/comecar?de=recomecar', { replaceUrl: true });
  }
}
