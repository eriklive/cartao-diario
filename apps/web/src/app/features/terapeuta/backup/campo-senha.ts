import { ChangeDetectionStrategy, Component, ElementRef, input, model, output, signal, viewChild } from '@angular/core';
import { Icone } from '../../../ui/icone';

/** Campo de senha com o olho. O nome do botão é fixo; o estado vai em `aria-pressed`. */
@Component({
  selector: 'cd-campo-senha',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .linha {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .cd-campo {
      flex: 1;
      min-width: 0;
    }
  `,
  template: `
    <label class="cd-rotulo-campo" [for]="campoId()">{{ rotulo() }}</label>
    <div class="linha">
      <input
        #campo
        class="cd-campo"
        [attr.autocomplete]="autocomplete()"
        autocapitalize="none"
        spellcheck="false"
        [id]="campoId()"
        [type]="visivel() ? 'text' : 'password'"
        [value]="valor()"
        [disabled]="desabilitado()"
        [attr.aria-describedby]="descritoPor()"
        (input)="valor.set($any($event.target).value)"
        (blur)="saiu.emit()"
      />
      <button
        type="button"
        class="cd-botao-icone"
        aria-label="Mostrar senha"
        [attr.aria-pressed]="visivel()"
        [attr.aria-controls]="campoId()"
        (click)="visivel.set(!visivel())"
      >
        <cd-icone [nome]="visivel() ? 'olho-riscado' : 'olho'" [tamanho]="22" />
      </button>
    </div>
  `,
})
export class CampoSenha {
  /** Não se chama `id`: o atributo ficaria também no host e o rótulo apontaria para ele. */
  readonly campoId = input.required<string>();
  readonly rotulo = input.required<string>();
  readonly valor = model('');
  readonly desabilitado = input(false);
  readonly descritoPor = input<string | null>(null);
  readonly autocomplete = input<'new-password' | 'current-password'>('new-password');
  readonly saiu = output<void>();
  protected readonly visivel = signal(false);
  private readonly campo = viewChild.required<ElementRef<HTMLInputElement>>('campo');

  focar(): void {
    this.campo().nativeElement.focus();
  }

  /** Foca com o texto selecionado, para digitar por cima ou corrigir. */
  selecionar(): void {
    this.focar();
    this.campo().nativeElement.select();
  }
}
