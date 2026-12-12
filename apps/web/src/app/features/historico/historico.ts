import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  NOMES_DIAS_CURTOS,
  TAMANHO_LOTE_HISTORICO,
  diaDaSemana,
  fatiarHistorico,
  montarHistorico,
  type GrupoDoHistorico,
  type ResumoDoDia,
} from '@cartao/shared/domain';
import { CartaoStore } from '../../core/dados/cartao-store';
import { ApoioCvv } from '../../ui/apoio';
import { Cabecalho } from '../../ui/cabecalho';
import { Icone } from '../../ui/icone';
import { SeloIntensidade } from '../../ui/intensidade';

/** "3 habilidades · H 5", "1 habilidade", "H 2"; vazio sem nenhum dos dois. */
export function textoHabilidades(r: Pick<ResumoDoDia, 'habilidades' | 'usoHabilidade'>): string {
  const partes: string[] = [];
  if (r.habilidades) partes.push(`${r.habilidades} ${r.habilidades === 1 ? 'habilidade' : 'habilidades'}`);
  if (r.usoHabilidade !== null) partes.push(`H ${r.usoHabilidade}`);
  return partes.join(' · ');
}

/** "Abrindo seu diário…" só aparece se a carga passar disso (evita piscar). */
export const ATRASO_CARREGANDO_MS = 300;

/** "Mais 4 semanas carregadas." e, na última carga, "… Este é o começo do seu diário." */
export function anuncioDeCarga(semanas: number, fim: boolean): string {
  const base = semanas === 1 ? 'Mais 1 semana carregada.' : `Mais ${semanas} semanas carregadas.`;
  return fim ? `${base} Este é o começo do seu diário.` : base;
}

/** Id do `h2` do grupo (alvo do foco ao carregar mais). */
export const idGrupo = (g: GrupoDoHistorico) => `${g.tipo === 'semana' ? 'semana' : 'vazias'}-${g.inicio}`;

/**
 * Histórico (#17): as páginas do diário agrupadas por semana, da mais recente
 * para a mais antiga. Só lê do store; nenhuma ação de escrita.
 */
@Component({
  selector: 'cd-historico',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ApoioCvv, Cabecalho, Icone, SeloIntensidade],
  templateUrl: './historico.html',
  styleUrl: './historico.scss',
})
export class HistoricoPagina {
  private readonly store = inject(CartaoStore);
  private readonly documento = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  protected readonly hoje = this.store.hoje;
  protected readonly erro = this.store.erro;
  /** Os grupos completos são baratos (só dados); o custo está no DOM, que recebe só os lotes abertos. */
  protected readonly historico = computed(() =>
    montarHistorico({
      indice: this.store.indice(),
      comportamentos: this.store.comportamentos(),
      fechamentos: this.store.fechamentos(),
      primeiroDia: this.store.primeiroDia(),
      hoje: this.store.hoje(),
    }),
  );
  /** Lotes de 4 grupos abertos (um bloco de semanas vazias conta como um grupo). */
  protected readonly lotes = signal(1);
  protected readonly fatia = computed(() => fatiarHistorico(this.historico().grupos, this.lotes()));
  protected readonly grupos = computed(() => this.fatia().visiveis);

  /** Só hoje, ainda sem nada: o diário começa hoje. */
  protected readonly inicial = computed(() => {
    const grupos = this.historico().grupos;
    if (grupos.length !== 1 || grupos[0].tipo !== 'semana') return false;
    const itens = grupos[0].itens;
    return itens.length === 1 && itens[0].tipo === 'dia' && itens[0].resumo.estado === 'hoje-vazio';
  });

  /** Texto da região `aria-live` ("Mais 4 semanas carregadas."). */
  protected readonly anuncio = signal('');

  private readonly passouDoAtraso = signal(false);
  protected readonly carregando = computed(
    () => this.passouDoAtraso() && !this.store.carregado() && !this.store.erro(),
  );
  /** A lista só aparece com os dados lidos: no erro e na carga, ela mostraria um diário vazio. */
  protected readonly mostrarLista = computed(() => this.store.carregado() && !this.store.erro());
  /** Tentativas de "Tentar de novo" que falharam de novo. */
  protected readonly tentativas = signal(0);
  protected readonly tentando = signal(false);

  protected readonly diaCurto = (data: string) => NOMES_DIAS_CURTOS[diaDaSemana(data)];
  protected readonly numeroDoDia = (data: string) => Number(data.slice(8));
  protected readonly textoHabilidades = textoHabilidades;
  protected readonly idGrupo = idGrupo;

  constructor() {
    const atraso = setTimeout(() => this.passouDoAtraso.set(true), ATRASO_CARREGANDO_MS);
    inject(DestroyRef).onDestroy(() => clearTimeout(atraso));
  }

  /** Abre mais um lote, anuncia quantas semanas entraram e leva o foco ao título do primeiro grupo novo. */
  mostrarAnteriores(): void {
    const primeiroNovo = this.lotes() * TAMANHO_LOTE_HISTORICO;
    this.lotes.update((n) => n + 1);
    const fatia = this.fatia();
    this.anunciar(anuncioDeCarga(fatia.semanasNoUltimoLote, !fatia.haMais));
    const grupo = fatia.visiveis[primeiroNovo];
    if (!grupo) return;
    afterNextRender(() => this.documento.getElementById(idGrupo(grupo))?.focus(), { injector: this.injector });
  }

  async tentarDeNovo(): Promise<void> {
    if (this.tentando()) return;
    this.tentando.set(true);
    try {
      await this.store.recarregar();
      if (this.store.erro()) this.tentativas.update((n) => n + 1);
    } finally {
      this.tentando.set(false);
    }
  }

  private anunciar(texto: string): void {
    // Limpa antes, para o leitor repetir a frase quando ela se repete.
    this.anuncio.set('');
    queueMicrotask(() => this.anuncio.set(texto));
  }
}
