import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CartaoStore } from './core/dados/cartao-store';
import { ApoioCvv } from './ui/apoio';
import { AvisosRegiao } from './ui/avisos';
import { CapaPrivacidade } from './ui/capa-privacidade';

@Component({
  selector: 'cd-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, AvisosRegiao, ApoioCvv, CapaPrivacidade],
  // Só a falha da primeira leitura (sem nenhum dado na memória) troca o app por esta tela.
  // Uma releitura que falha depois (outra aba gravou) mantém as telas; o Histórico oferece "Tentar de novo".
  template: `
    @if (store.erro() && !store.carregado()) {
      <main class="cd-tela">
        <div class="cd-conteudo">
          <h1 class="cd-titulo-tela">Não foi possível abrir seus dados</h1>
          <p class="cd-subtitulo">
            Este navegador bloqueou o armazenamento do app. Isso costuma acontecer em janelas anônimas ou com dados de
            sites desativados. Abra o app numa janela normal ou instale-o na tela de início.
          </p>
          <cd-apoio-cvv />
        </div>
      </main>
    } @else {
      <router-outlet />
    }
    <cd-avisos />
    <cd-capa-privacidade />
  `,
})
export class App {
  protected readonly store = inject(CartaoStore);
}
