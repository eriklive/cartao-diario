import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink, Scroll, type UrlTree } from '@angular/router';
import { filter, take } from 'rxjs';
import {
  NOMES_DIAS_CURTOS,
  TAMANHO_LOTE_HISTORICO,
  diaDaSemana,
  fatiarHistorico,
  montarHistorico,
  type ResumoDoDia,
} from '@cartao/shared/domain';
import { CartaoStore } from '../../core/dados/cartao-store';
import { ApoioCvv } from '../../ui/apoio';
import { Cabecalho } from '../../ui/cabecalho';
import { Icone } from '../../ui/icone';
import { SeloIntensidade } from '../../ui/intensidade';
import { LembreteBackup } from '../../ui/lembrete-backup';
import { PosicaoHistorico, alvoNoHistorico, idDiaNoHistorico, idGrupo, idSequencia } from './posicao-historico';

/** "3 habilidades · H 5", "1 habilidade", "H 2"; vazio sem nenhum dos dois. */
export function textoHabilidades(r: Pick<ResumoDoDia, 'habilidades' | 'usoHabilidade'>): string {
  const partes: string[] = [];
  if (r.habilidades) partes.push(`${r.habilidades} ${r.habilidades === 1 ? 'habilidade' : 'habilidades'}`);
  if (r.usoHabilidade !== null) partes.push(`H ${r.usoHabilidade}`);
  return partes.join(' · ');
}

/** "Mais 4 semanas carregadas." e, na última carga, "… Este é o começo do seu diário." */
export function anuncioDeCarga(semanas: number, fim: boolean): string {
  const base = semanas === 1 ? 'Mais 1 semana carregada.' : `Mais ${semanas} semanas carregadas.`;
  return fim ? `${base} Este é o começo do seu diário.` : base;
}

/** A navegação anterior mostrava a página do dia aberta pelo Histórico (`/dia/…?origem=historico`). */
export function veioDaPaginaDoDia(url: UrlTree | null | undefined): boolean {
  const segmentos = url?.root.children['primary']?.segments ?? [];
  return segmentos[0]?.path === 'dia' && url?.queryParams['origem'] === 'historico';
}

/**
 * Histórico (#17): as páginas do diário agrupadas por semana, da mais recente
 * para a mais antiga. Só lê do store; nenhuma ação de escrita.
 */
@Component({
  selector: 'cd-historico',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ApoioCvv, Cabecalho, Icone, LembreteBackup, SeloIntensidade],
  templateUrl: './historico.html',
  styleUrl: './historico.scss',
})
export class HistoricoPagina {
  private readonly store = inject(CartaoStore);
  private readonly documento = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly posicao = inject(PosicaoHistorico);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private routerRolou = false;
  private depoisDaRolagemDoRouter: (() => void) | null = null;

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

  /**
   * A lista só aparece com os dados lidos: no erro ela mostraria um diário vazio.
   * Não há estado "Abrindo seu diário…": a guarda `exigeConfiguracao` espera a
   * primeira leitura antes de abrir a tela, então ela nunca nasce sem dados.
   */
  protected readonly mostrarLista = computed(() => this.store.carregado() && !this.store.erro());
  /** Tentativas de "Tentar de novo" que falharam de novo. */
  protected readonly tentativas = signal(0);
  protected readonly tentando = signal(false);

  protected readonly diaCurto = (data: string) => NOMES_DIAS_CURTOS[diaDaSemana(data)];
  protected readonly numeroDoDia = (data: string) => Number(data.slice(8));
  protected readonly textoHabilidades = textoHabilidades;
  protected readonly idGrupo = idGrupo;
  protected readonly idDia = idDiaNoHistorico;
  protected readonly idSequencia = idSequencia;

  constructor() {
    // O Router leva a página ao topo depois de cada navegação (`scrollPositionRestoration: 'top'`),
    // um pouco depois de a tela aparecer. O evento chega aqui antes de o Router rolar, por isso o
    // `setTimeout`. Assinado já na criação, para não perder o evento da navegação que abriu a tela.
    this.router.events
      .pipe(
        filter((e) => e instanceof Scroll),
        take(1),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        const espera = setTimeout(() => {
          this.routerRolou = true;
          this.depoisDaRolagemDoRouter?.();
          this.depoisDaRolagemDoRouter = null;
        });
        this.destroyRef.onDestroy(() => clearTimeout(espera));
      });
    // Só a volta da página do dia aberta pelo Histórico restaura o ponto da lista. Por qualquer outro
    // caminho (Hoje, aba Semana, fechamento, ou depois de sair do dia por "Concluir"), a lista abre do topo.
    // A navegação que abriu a tela: em curso (se ainda não terminou) ou a última concluída.
    const navegacao = this.router.currentNavigation() ?? this.router.lastSuccessfulNavigation();
    const voltouDoDia = veioDaPaginaDoDia(navegacao?.previousNavigation?.finalUrl);
    const restaurar = effect(() => {
      if (!this.mostrarLista()) return;
      restaurar.destroy();
      untracked(() => {
        // O dia guardado vale para uma volta só: é limpo mesmo quando não é usado.
        const data = this.posicao.usarDiaEmFoco();
        if (voltouDoDia && data) this.voltarAoDia(data);
      });
    });
  }

  /** Abre os lotes até o dia que estava aberto e devolve o foco à linha dele. */
  private voltarAoDia(data: string): void {
    const grupos = this.historico().grupos;
    const alvo = alvoNoHistorico(grupos, data);
    if (!alvo) return;
    this.lotes.set(this.posicao.lotesPara(grupos, data));
    const elemento = () => this.documento.getElementById(alvo.id);
    const rolarAteODia = () => {
      const reduzido = this.documento.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
      elemento()?.scrollIntoView?.({ block: 'center', behavior: reduzido ? 'instant' : 'smooth' });
    };
    afterNextRender(
      () => {
        elemento()?.focus({ preventScroll: true });
        // Uma rolagem só: depois da do Router, que leva a página ao topo e cortaria a rolagem suave.
        if (this.routerRolou) rolarAteODia();
        else this.depoisDaRolagemDoRouter = rolarAteODia;
      },
      { injector: this.injector },
    );
  }

  /** Abre mais um lote, anuncia quantas semanas entraram e leva o foco ao título do primeiro grupo novo. */
  mostrarAnteriores(): void {
    const primeiroNovo = this.lotes() * TAMANHO_LOTE_HISTORICO;
    this.lotes.update((n) => n + 1);
    this.posicao.lembrarLotes(this.lotes());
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
      if (this.store.erro()) {
        this.tentativas.update((n) => n + 1);
        return;
      }
      // Deu certo: uma falha mais tarde volta a ser a primeira. O botão sai da tela, e o foco vai para a primeira semana.
      this.tentativas.set(0);
      afterNextRender(
        () => {
          const grupo = this.grupos()[0];
          if (grupo) this.documento.getElementById(idGrupo(grupo))?.focus();
        },
        { injector: this.injector },
      );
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
