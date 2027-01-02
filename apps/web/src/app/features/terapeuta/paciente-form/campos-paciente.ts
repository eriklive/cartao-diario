import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  model,
  output,
} from '@angular/core';
import {
  CONTATOS_MAX,
  MENSAGENS_PACIENTE,
  NOME_CONTATO_MAX,
  NOME_PACIENTE_MAX,
  OBSERVACAO_PACIENTE_MAX,
  RELACAO_CONTATO_MAX,
  type DataLocal,
} from '@cartao/shared/models';
import { Icone } from '../../../ui/icone';
import { SEM_ERROS, contatoVazio, type ContatoForm, type ErrosDoForm, type FormPaciente } from './formulario';

type CampoTexto = 'nome' | 'inicioEm' | 'observacao';

/** Os campos da ficha, iguais no cadastro e na edição. Quem grava é a tela. */
@Component({
  selector: 'cd-campos-paciente',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone],
  styles: `
    :host,
    .grupo,
    section {
      display: flex;
      flex-direction: column;
    }
    :host {
      gap: 16px;
    }
    .grupo {
      gap: 6px;
    }
    section {
      gap: 10px;
    }
    .erro {
      display: flex;
      gap: 6px;
      align-items: flex-start;
    }
    .linha {
      display: flex;
      gap: 8px;
      align-items: flex-start;
      justify-content: space-between;
    }
    .linha .cd-ajuda:last-child {
      white-space: nowrap;
    }
    .cabeca-contato {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    h3 {
      font-size: 17px;
    }
  `,
  template: `
    <div class="grupo">
      <label class="cd-rotulo-campo" for="paciente-nome">Nome ou apelido</label>
      <input
        id="paciente-nome"
        class="cd-campo"
        type="text"
        autocomplete="off"
        aria-required="true"
        [maxLength]="maximoNome"
        [value]="valor().nome"
        [attr.aria-invalid]="erros().nome ? 'true' : null"
        [attr.aria-describedby]="erros().nome ? 'erro-nome' : repetido() ? 'aviso-nome' : null"
        (input)="mudar('nome', $any($event.target).value)"
      />
      @if (erros().nome; as erro) {
        <p class="cd-erro-campo erro" id="erro-nome"><cd-icone nome="alerta" [tamanho]="16" />{{ erro }}</p>
      }
      <div aria-live="polite">
        @if (repetido()) {
          <p class="cd-aviso" id="aviso-nome">{{ textoRepetido }}</p>
        }
      </div>
    </div>

    <div class="grupo">
      <label class="cd-rotulo-campo" for="paciente-inicio">Início do acompanhamento (opcional)</label>
      <input
        id="paciente-inicio"
        class="cd-campo"
        type="date"
        [max]="hoje()"
        [value]="valor().inicioEm"
        [attr.aria-invalid]="erros().inicioEm ? 'true' : null"
        [attr.aria-describedby]="erros().inicioEm ? 'erro-inicio' : null"
        (input)="mudar('inicioEm', $any($event.target).value)"
      />
      @if (erros().inicioEm; as erro) {
        <p class="cd-erro-campo erro" id="erro-inicio"><cd-icone nome="alerta" [tamanho]="16" />{{ erro }}</p>
      }
    </div>

    <div class="grupo">
      <label class="cd-rotulo-campo" for="paciente-observacao">Observação (opcional)</label>
      <textarea
        id="paciente-observacao"
        class="cd-campo"
        rows="3"
        aria-describedby="ajuda-observacao"
        [maxLength]="maximoObservacao"
        [value]="valor().observacao"
        (input)="mudar('observacao', $any($event.target).value)"
      ></textarea>
      <div class="linha">
        <p class="cd-ajuda" id="ajuda-observacao">Só o essencial. Evite diagnóstico e dados que não precisa.</p>
        <span class="cd-ajuda">{{ valor().observacao.length }}/{{ maximoObservacao }}</span>
      </div>
    </div>

    <section aria-labelledby="sec-contatos">
      <h2 id="sec-contatos" class="cd-rotulo-secao">Contatos de emergência</h2>
      <p class="cd-ajuda">Até {{ maximoContatos }}. Ficam no topo da ficha.</p>

      @for (c of valor().contatos; track c.id; let i = $index) {
        <div class="cd-cartao" role="group" [attr.aria-labelledby]="'titulo-contato-' + c.id">
          <div class="cabeca-contato">
            <h3 [id]="'titulo-contato-' + c.id">Contato {{ i + 1 }}</h3>
            <button
              type="button"
              class="cd-botao cd-botao--texto"
              [attr.aria-label]="'Remover contato ' + (i + 1)"
              (click)="remover(c.id)"
            >
              Remover
            </button>
          </div>
          <div class="grupo">
            <label class="cd-rotulo-campo" [for]="'contato-nome-' + c.id">Nome</label>
            <input
              class="cd-campo"
              type="text"
              autocomplete="off"
              [id]="'contato-nome-' + c.id"
              [maxLength]="maximoNomeContato"
              [value]="c.nome"
              (input)="mudarContato(c.id, 'nome', $any($event.target).value)"
            />
          </div>
          <div class="grupo">
            <label class="cd-rotulo-campo" [for]="'contato-relacao-' + c.id">Relação (opcional)</label>
            <input
              class="cd-campo"
              type="text"
              autocomplete="off"
              placeholder="ex.: mãe, amigo"
              [id]="'contato-relacao-' + c.id"
              [maxLength]="maximoRelacao"
              [value]="c.relacao"
              (input)="mudarContato(c.id, 'relacao', $any($event.target).value)"
            />
          </div>
          <div class="grupo">
            <label class="cd-rotulo-campo" [for]="'contato-telefone-' + c.id">Telefone</label>
            <input
              class="cd-campo"
              type="tel"
              inputmode="tel"
              autocomplete="off"
              aria-required="true"
              [id]="'contato-telefone-' + c.id"
              [value]="c.telefone"
              [attr.aria-invalid]="erros().telefones[c.id] ? 'true' : null"
              [attr.aria-describedby]="erros().telefones[c.id] ? 'erro-telefone-' + c.id : null"
              (input)="mudarContato(c.id, 'telefone', $any($event.target).value)"
              (blur)="saiuDoTelefone.emit(c.id)"
            />
            @if (erros().telefones[c.id]; as erro) {
              <p class="cd-erro-campo erro" [id]="'erro-telefone-' + c.id">
                <cd-icone nome="alerta" [tamanho]="16" />{{ erro }}
              </p>
            }
          </div>
        </div>
      }

      @if (cheio()) {
        <p class="cd-ajuda">{{ textoLimite }}</p>
      } @else {
        <button type="button" class="cd-botao adicionar" (click)="adicionar()">
          <cd-icone nome="mais" [tamanho]="18" />Adicionar contato
        </button>
      }
    </section>
  `,
})
export class CamposPacienteForm {
  readonly valor = model.required<FormPaciente>();
  readonly erros = input<ErrosDoForm>(SEM_ERROS);
  /** Já há outra ficha com este nome (aviso, não impede salvar). */
  readonly repetido = input(false);
  readonly hoje = input.required<DataLocal>();
  readonly saiuDoTelefone = output<string>();

  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly maximoNome = NOME_PACIENTE_MAX;
  protected readonly maximoObservacao = OBSERVACAO_PACIENTE_MAX;
  protected readonly maximoContatos = CONTATOS_MAX;
  protected readonly maximoNomeContato = NOME_CONTATO_MAX;
  protected readonly maximoRelacao = RELACAO_CONTATO_MAX;
  protected readonly textoRepetido = MENSAGENS_PACIENTE.nomeDuplicado;
  protected readonly textoLimite = MENSAGENS_PACIENTE.limiteContatos;
  protected readonly cheio = computed(() => this.valor().contatos.length >= CONTATOS_MAX);

  /** Foca o primeiro campo com erro, depois de os erros aparecerem. */
  focarPrimeiroErro(): void {
    this.focar('[aria-invalid="true"]');
  }

  adicionar(): void {
    if (this.cheio()) return;
    const contato = contatoVazio();
    this.valor.update((f) => ({ ...f, contatos: [...f.contatos, contato] }));
    this.focar(`#contato-nome-${contato.id}`);
  }

  protected remover(id: string): void {
    this.valor.update((f) => ({ ...f, contatos: f.contatos.filter((c) => c.id !== id) }));
    this.focar('.adicionar');
  }

  protected mudar(campo: CampoTexto, texto: string): void {
    this.valor.update((f) => ({ ...f, [campo]: texto }));
  }

  protected mudarContato(id: string, campo: keyof Omit<ContatoForm, 'id'>, texto: string): void {
    this.valor.update((f) => ({
      ...f,
      contatos: f.contatos.map((c) => (c.id === id ? { ...c, [campo]: texto } : c)),
    }));
  }

  private focar(seletor: string): void {
    afterNextRender(() => this.elemento.nativeElement.querySelector<HTMLElement>(seletor)?.focus(), {
      injector: this.injector,
    });
  }
}
