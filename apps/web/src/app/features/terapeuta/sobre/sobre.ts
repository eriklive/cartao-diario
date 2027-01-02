import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Cabecalho } from '../../../ui/cabecalho';

/** O que o modo é e como os dados são protegidos (RN28). Sem dado nenhum de paciente. */
@Component({
  selector: 'cd-sobre-terapeuta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Cabecalho],
  styles: `
    ul {
      margin: 0;
      padding-left: 20px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
  `,
  template: `
    <main class="cd-tela">
      <cd-cabecalho
        titulo="Sobre o modo terapeuta"
        selo="Modo terapeuta"
        voltarPara="/terapeuta"
        [voltarNoHistorico]="true"
      />
      <div class="cd-conteudo">
        <ul>
          <li>Os dados ficam só neste aparelho, cifrados com o seu PIN.</li>
          <li>Você é responsável pela guarda e pelo sigilo. O app não é prontuário.</li>
          <li>Sem backup, quem perde o aparelho ou o PIN perde os dados.</li>
          <li>Use um aparelho só seu, com bloqueio de tela.</li>
        </ul>
        <h2 class="cd-rotulo-secao">Como os dados são protegidos</h2>
        <p>
          Os dados dos pacientes ficam só neste celular, cifrados com uma chave que depende do seu PIN. Sem o PIN, o app
          não consegue lê-los.
        </p>
        <p>Depois de algumas tentativas erradas, o app pede uma pausa. Ele nunca apaga os dados sozinho.</p>
        <p>
          A pausa só vale dentro do app. Quem copiar os arquivos de um celular desbloqueado pode tentar adivinhar o PIN
          fora dele. Por isso, use o bloqueio de tela do celular e, se quiser mais proteção, um PIN mais longo (até 12
          números).
        </p>
        <p>O backup é um arquivo cifrado com uma senha própria, diferente do PIN.</p>
      </div>
    </main>
  `,
})
export class SobreTerapeutaPagina {}
