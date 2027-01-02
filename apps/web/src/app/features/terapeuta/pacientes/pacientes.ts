import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { contarPorAba, filtrarPacientes, formatarDataNumerica, type AbaPacientes } from '@cartao/shared/domain';
import { map } from 'rxjs';
import { PacientesStore } from '../../../core/terapeuta/pacientes';
import { Cabecalho } from '../../../ui/cabecalho';
import { Icone } from '../../../ui/icone';
import { DESTINOS_TERAPEUTA } from '../../../ui/menu-principal';
import { BotaoBloquear } from '../botao-bloquear';
import { IniciaisPaciente } from '../iniciais-paciente';
import { EstadoListaPacientes } from './estado-lista';

/** Quanto esperar a pessoa parar de digitar para anunciar o resultado. */
export const ESPERA_ANUNCIO_MS = 500;

const NOME_DA_ABA: Record<AbaPacientes, string> = { ativos: 'Ativos', encerrados: 'Encerrados' };

export function textoEncontrados(total: number): string {
  if (!total) return 'Nenhum paciente encontrado';
  return total === 1 ? '1 paciente encontrado' : `${total} pacientes encontrados`;
}

/** Lista de pacientes em Ativos e Encerrados, com busca sem acento (RN11 a RN16). */
@Component({
  selector: 'cd-pacientes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotaoBloquear, Cabecalho, Icone, IniciaisPaciente, RouterLink],
  styles: `
    .abas {
      display: grid;
      grid-template-columns: 1fr 1fr;
    }
    .aba {
      min-height: 48px;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 4px 8px;
      border-bottom: 3px solid transparent;
      color: var(--cd-texto);
      text-align: center;
      text-decoration: none;
    }
    /* A aba escolhida não se marca só pela cor: sublinhado e negrito. */
    .aba[aria-current='page'] {
      border-bottom-color: var(--cd-primaria);
      font-weight: 700;
    }
    .campo {
      width: 100%;
    }
    .nome {
      overflow-wrap: anywhere;
    }
    .vazio {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
    }
  `,
  template: `
    <main class="cd-tela">
      <cd-cabecalho titulo="Pacientes" selo="Modo terapeuta" [menu]="true" [destinosMenu]="destinos">
        <cd-botao-bloquear cdAcoes />
        <a cdAcoes class="cd-botao-icone" routerLink="/terapeuta/pacientes/novo" aria-label="Novo paciente">
          <cd-icone nome="mais" [tamanho]="22" />
        </a>
      </cd-cabecalho>

      <div class="cd-conteudo">
        <nav class="abas" aria-label="Situação do acompanhamento">
          @for (a of abas(); track a.valor) {
            <a
              class="aba"
              routerLink="/terapeuta/pacientes"
              [queryParams]="a.parametros"
              [replaceUrl]="true"
              [attr.aria-current]="a.valor === aba() ? 'page' : null"
              [attr.aria-label]="a.nome"
              >{{ a.rotulo }}</a
            >
          }
        </nav>

        <div>
          <label for="busca-pacientes" class="cd-visualmente-oculto">Buscar por nome</label>
          <input
            id="busca-pacientes"
            class="cd-campo campo"
            type="search"
            autocomplete="off"
            spellcheck="false"
            placeholder="Buscar por nome"
            [value]="busca()"
            (input)="busca.set($any($event.target).value)"
          />
          <p class="cd-visualmente-oculto" aria-live="polite">{{ anuncio() }}</p>
        </div>

        @if (lista().length) {
          <ul class="cd-lista">
            @for (p of lista(); track p.id) {
              <li>
                <a class="cd-lista__item" [routerLink]="['/terapeuta/pacientes', p.id]">
                  <cd-iniciais-paciente [nome]="p.nome" />
                  <span class="cd-lista__texto">
                    <span class="cd-lista__titulo nome">{{ p.nome }}</span>
                    @if (p.encerradoEm) {
                      <span class="cd-lista__detalhe">encerrado em {{ data(p.encerradoEm) }}</span>
                    }
                  </span>
                  <cd-icone nome="avancar" [tamanho]="18" />
                </a>
              </li>
            }
          </ul>
        } @else if (busca().trim()) {
          <div class="vazio">
            <p>Nenhum paciente {{ aba() === 'ativos' ? 'ativo' : 'encerrado' }} com “{{ busca().trim() }}”.</p>
            <button type="button" class="cd-botao" (click)="busca.set('')">Limpar busca</button>
            @if (naOutraAba(); as outra) {
              <a
                class="cd-botao cd-botao--texto"
                routerLink="/terapeuta/pacientes"
                [queryParams]="outra.parametros"
                [replaceUrl]="true"
                >Procurar em {{ outra.nomeDaAba }}</a
              >
            }
          </div>
        } @else if (aba() === 'ativos') {
          <p>
            Aqui você organiza as pessoas que acompanha: ficha curta e contatos de emergência. Tudo fica só neste
            aparelho.
          </p>
          <a class="cd-botao cd-botao--primario" routerLink="/terapeuta/pacientes/novo">Cadastrar primeiro paciente</a>
        } @else {
          <p>Nenhum acompanhamento encerrado. Quando você encerrar um, ele vem para cá, sem perder nada.</p>
        }
      </div>
    </main>
  `,
})
export class PacientesPagina {
  private readonly pacientes = inject(PacientesStore);
  private readonly estado = inject(EstadoListaPacientes);

  protected readonly destinos = DESTINOS_TERAPEUTA;
  protected readonly data = formatarDataNumerica;
  protected readonly busca = this.estado.busca;
  protected readonly aba = toSignal(
    inject(ActivatedRoute).queryParamMap.pipe(
      map((p): AbaPacientes => (p.get('aba') === 'encerrados' ? 'encerrados' : 'ativos')),
    ),
    { requireSync: true },
  );

  protected readonly abas = computed(() => {
    const totais = contarPorAba(this.pacientes.pacientes());
    return (['ativos', 'encerrados'] as const).map((valor) => ({
      valor,
      parametros: parametrosDa(valor),
      rotulo: `${NOME_DA_ABA[valor]} (${totais[valor]})`,
      nome: `${NOME_DA_ABA[valor]}, ${totais[valor]} ${totais[valor] === 1 ? 'paciente' : 'pacientes'}`,
    }));
  });
  protected readonly lista = computed(() => filtrarPacientes(this.pacientes.pacientes(), this.aba(), this.busca()));
  /** A outra aba, só se a mesma busca achar alguém lá. */
  protected readonly naOutraAba = computed(() => {
    const outra: AbaPacientes = this.aba() === 'ativos' ? 'encerrados' : 'ativos';
    if (!filtrarPacientes(this.pacientes.pacientes(), outra, this.busca()).length) return null;
    return { nomeDaAba: NOME_DA_ABA[outra], parametros: parametrosDa(outra) };
  });

  protected readonly anuncio = signal('');

  constructor() {
    effect(() => this.estado.aba.set(this.aba()));
    effect((aoRefazer) => {
      const termo = this.busca().trim();
      const total = this.lista().length;
      this.anuncio.set('');
      if (!termo) return;
      const espera = setTimeout(() => this.anuncio.set(textoEncontrados(total)), ESPERA_ANUNCIO_MS);
      aoRefazer(() => clearTimeout(espera));
    });
  }
}

const parametrosDa = (aba: AbaPacientes) => (aba === 'encerrados' ? { aba } : {});
