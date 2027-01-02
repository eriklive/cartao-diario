import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PacientesStore } from '../../../core/terapeuta/pacientes';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { Cabecalho } from '../../../ui/cabecalho';
import { Icone } from '../../../ui/icone';
import { DESTINOS_TERAPEUTA } from '../../../ui/menu-principal';
import { BotaoBloquear } from '../botao-bloquear';
import { IniciaisPaciente } from '../iniciais-paciente';
import { LembreteBackupTerapeuta } from './lembrete-backup-terapeuta';

export const TEXTO_DADOS_NAO_ABRIRAM = 'Não deu para abrir os dados do modo. Bloqueie e desbloqueie de novo.';

/**
 * Início do modo (RN9, RN10). Só é desenhado com os dados já decifrados (a
 * tela do PIN espera por eles), então não há estado de carregamento.
 */
@Component({
  selector: 'cd-inicio-terapeuta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotaoBloquear, Cabecalho, Icone, IniciaisPaciente, LembreteBackupTerapeuta, RouterLink],
  styles: `
    section {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .nome {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
  template: `
    <main class="cd-tela">
      <cd-cabecalho [titulo]="titulo()" selo="Modo terapeuta" [menu]="true" [destinosMenu]="destinos">
        <cd-botao-bloquear cdAcoes />
      </cd-cabecalho>

      <div class="cd-conteudo">
        @if (!perfil()) {
          <p class="cd-aviso cd-aviso--alerta" role="alert">{{ textoFalha }}</p>
        } @else {
          <cd-lembrete-backup-terapeuta />
          @if (total()) {
            <div class="cd-lista">
              <a class="cd-lista__item" routerLink="/terapeuta/pacientes">
                <cd-icone nome="pessoas" [tamanho]="24" />
                <span class="cd-lista__texto">
                  <span class="cd-lista__titulo">Pacientes</span>
                  <span class="cd-lista__detalhe">{{ ativos() }}</span>
                </span>
                <cd-icone nome="avancar" [tamanho]="18" />
              </a>
            </div>
          }
          @if (!total()) {
            <div class="cd-cartao">
              <p>
                Aqui você organiza as pessoas que acompanha: ficha curta e contatos de emergência. Tudo fica só neste
                aparelho.
              </p>
              <a class="cd-botao cd-botao--primario" routerLink="/terapeuta/pacientes/novo">
                Cadastrar primeiro paciente
              </a>
            </div>
            <a class="cd-botao cd-botao--texto" routerLink="/terapeuta/sobre">Sobre o modo terapeuta</a>
          }
          @if (recentes().length) {
            <section aria-labelledby="sec-recentes">
              <h2 id="sec-recentes" class="cd-rotulo-secao">Abertos recentemente</h2>
              <ul class="cd-lista">
                @for (p of recentes(); track p.id) {
                  <li>
                    <a class="cd-lista__item" [routerLink]="['/terapeuta/pacientes', p.id]">
                      <cd-iniciais-paciente [nome]="p.nome" />
                      <span class="cd-lista__titulo nome">{{ p.nome }}</span>
                      <cd-icone nome="avancar" [tamanho]="18" />
                    </a>
                  </li>
                }
              </ul>
            </section>
          }
        }
      </div>
    </main>
  `,
})
export class InicioTerapeutaPagina {
  private readonly store = inject(TerapeutaStore);
  private readonly pacientes = inject(PacientesStore);

  protected readonly destinos = DESTINOS_TERAPEUTA;
  protected readonly textoFalha = TEXTO_DADOS_NAO_ABRIRAM;
  protected readonly perfil = this.store.perfil;
  protected readonly titulo = computed(() => {
    const nome = this.perfil()?.nome;
    return nome ? `Olá, ${nome}` : 'Olá';
  });
  protected readonly total = computed(() => this.pacientes.pacientes().length);
  protected readonly recentes = this.pacientes.recentes;
  protected readonly ativos = computed(() => {
    const quantos = this.pacientes.ativos().length;
    if (!quantos) return 'Nenhum ativo';
    return quantos === 1 ? '1 ativo' : `${quantos} ativos`;
  });
}
