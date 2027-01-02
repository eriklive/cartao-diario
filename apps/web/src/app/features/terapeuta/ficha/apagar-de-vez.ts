import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { nomeConfere } from '@cartao/shared/domain';
import { MENSAGENS_PACIENTE, type Paciente } from '@cartao/shared/models';
import { Dialogo } from '../../../ui/dialogo';
import { textoOQueSai } from './textos';

/** "Apagar de vez" (RN24): só confirma com o nome digitado, sem contar caixa e acento. */
@Component({
  selector: 'cd-apagar-de-vez',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dialogo, RouterLink],
  styles: `
    .corpo {
      display: flex;
      flex-direction: column;
      gap: 10px;
      overflow-wrap: anywhere;
    }
    a {
      align-self: flex-start;
    }
  `,
  template: `
    <cd-dialogo
      [aberto]="aberto()"
      [titulo]="'Apagar ' + paciente().nome + ' de vez?'"
      [mensagem]="oQueSai()"
      rotuloConfirmar="Apagar de vez"
      [perigoso]="true"
      (cancelar)="fechar()"
      (confirmar)="conferir()"
    >
      <div class="corpo">
        <p class="cd-ajuda">
          Se você é psicóloga(o) e usa estes registros no seu registro documental, guarde uma cópia antes: o CFP pede
          guarda mínima de 5 anos.
        </p>
        <a class="cd-botao cd-botao--texto" routerLink="/terapeuta/ajustes/backup">Fazer backup antes</a>
        <label for="nome-para-apagar">Para confirmar, digite o nome: {{ paciente().nome }}</label>
        <input
          id="nome-para-apagar"
          class="cd-campo"
          type="text"
          autocomplete="off"
          spellcheck="false"
          #campo
          [value]="texto()"
          [attr.aria-invalid]="erro() ? 'true' : null"
          [attr.aria-describedby]="erro() ? 'erro-nome-para-apagar' : null"
          (input)="digitar($any($event.target).value)"
          (keydown.enter)="conferir()"
        />
        <div role="alert">
          @if (erro()) {
            <p class="cd-erro-campo" id="erro-nome-para-apagar">{{ erro() }}</p>
          }
        </div>
      </div>
    </cd-dialogo>
  `,
})
export class ApagarDeVez {
  readonly aberto = input(false);
  readonly paciente = input.required<Paciente>();
  readonly cancelar = output<void>();
  readonly confirmado = output<void>();

  /** Cada abertura começa em branco. */
  protected readonly texto = linkedSignal({ source: this.aberto, computation: () => '' });
  private readonly errou = signal(false);
  protected readonly erro = computed(() =>
    this.aberto() && this.errou() ? MENSAGENS_PACIENTE.nomeNaoConfere(this.paciente().nome) : '',
  );
  protected readonly oQueSai = computed(() => textoOQueSai(this.paciente().contatos.length));

  private readonly campo = viewChild.required<ElementRef<HTMLInputElement>>('campo');

  constructor() {
    const injector = inject(Injector);
    // O foco vai para o nome, depois de o diálogo abrir.
    effect(() => {
      if (this.aberto()) afterNextRender(() => this.campo().nativeElement.focus(), { injector });
    });
  }

  protected digitar(texto: string): void {
    this.texto.set(texto);
    this.errou.set(false);
  }

  protected fechar(): void {
    this.errou.set(false);
    this.cancelar.emit();
  }

  protected conferir(): void {
    if (!nomeConfere(this.texto(), this.paciente().nome)) {
      this.errou.set(true);
      return;
    }
    this.confirmado.emit();
  }
}
