import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApoioCvv } from '../../../ui/apoio';
import { Cabecalho } from '../../../ui/cabecalho';
import { Icone } from '../../../ui/icone';

/**
 * Saídas para quem esqueceu o PIN (RN23, RN24). Porta: nada do que está
 * guardado aparece.
 */
@Component({
  selector: 'cd-esqueci-pin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ApoioCvv, Cabecalho, Icone, RouterLink],
  styles: `
    .perigo {
      color: var(--cd-perigo);
    }
  `,
  template: `
    <main class="cd-tela">
      <cd-cabecalho titulo="Esqueci o PIN" voltarPara="/terapeuta/desbloquear" />
      <div class="cd-conteudo">
        <p>
          Sem servidor, não existe recuperação por e-mail ou código. Ninguém consegue abrir estes dados sem o PIN, nem
          quem fez o app.
        </p>
        <p>Se lembrar depois, pode tentar de novo: nada foi apagado.</p>
        <div class="cd-lista">
          <a class="cd-lista__item" routerLink="/terapeuta/restaurar">
            <span class="cd-lista__texto">
              <span class="cd-lista__titulo">Restaurar um backup cifrado</span>
              <span class="cd-lista__detalhe">Use o arquivo .backup e a senha dele. Depois, crie um PIN novo.</span>
            </span>
            <cd-icone nome="avancar" [tamanho]="18" />
          </a>
          <a class="cd-lista__item" routerLink="/terapeuta/recomecar">
            <span class="cd-lista__texto">
              <span class="cd-lista__titulo perigo">Recomeçar o modo do zero</span>
              <span class="cd-lista__detalhe">
                Apaga os dados dos pacientes neste celular. Seu diário pessoal não muda.
              </span>
            </span>
            <cd-icone nome="avancar" [tamanho]="18" />
          </a>
        </div>
        <a class="cd-botao cd-botao--largo" routerLink="/terapeuta/desbloquear">Tentar o PIN de novo</a>
        <cd-apoio-cvv />
      </div>
    </main>
  `,
})
export class EsqueciPinPagina {}
