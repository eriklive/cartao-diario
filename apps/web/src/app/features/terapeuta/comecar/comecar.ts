import { DOCUMENT, Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ModoJaExiste } from '../../../core/terapeuta/cofre-terapeuta';
import { FocoDaTela } from '../../../core/foco-da-tela';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { CriarPin } from '../criar-pin/criar-pin';

/**
 * Ativação do modo. Por enquanto só o passo 2 (criar o PIN); "Sobre" e "Nome"
 * são da #54.
 */
@Component({
  selector: 'cd-comecar-terapeuta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CriarPin],
  template: `<cd-criar-pin [pontos]="true" [salvar]="criar" (sair)="voltar()" />`,
})
export class ComecarPagina {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly documento = inject(DOCUMENT);
  private readonly foco = inject(FocoDaTela);

  protected readonly criar = async (pin: string): Promise<void> => {
    try {
      await this.sessao.criar(pin);
    } catch (erro) {
      // Criado em outra aba enquanto esta preenchia: o caminho é digitar o PIN.
      if (!(erro instanceof ModoJaExiste)) throw erro;
      await this.router.navigateByUrl('/terapeuta/desbloquear', { replaceUrl: true });
      return;
    }
    this.foco.focarTituloAoChegar();
    await this.router.navigateByUrl('/terapeuta', { replaceUrl: true });
  };

  protected voltar(): void {
    const estado = this.documento.defaultView?.history.state as { navigationId?: number } | null;
    if ((estado?.navigationId ?? 0) > 1) this.location.back();
    else void this.router.navigateByUrl('/hoje', { replaceUrl: true });
  }
}
