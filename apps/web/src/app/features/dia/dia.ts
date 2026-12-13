import { DOCUMENT, Location, NgTemplateOutlet } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  afterNextRender,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ANOTACAO_MAX, INTENSIDADE_MAX, type Comportamento, type Registro } from '@cartao/shared/models';
import {
  NOMES_DIAS,
  NOMES_DIAS_CURTOS,
  diaDaSemana,
  diferencaEmDias,
  estaOculto,
  estadoDaLinha,
  exigeApoio,
  formatarDataLonga,
  formatarDiaCurto,
  formatarDiaMes,
  incompletasDoDia,
  podeEditarDia,
  podeResponderSeguiu,
  registrosDoDia,
  resumirResposta,
  somarDias,
  RESPOSTA_MARCADA,
  tituloDoDia,
  ultimoDiaEditavel,
  validarNomeComportamento,
  visiveisNoDia,
  type EstadoDaLinha,
} from '@cartao/shared/domain';
import { CartaoStore, ErroDeValidacao } from '../../core/dados/cartao-store';
import type { SaidaConfirmavel } from '../../core/guardas';
import { ApoioDestaque } from '../../ui/apoio';
import { Avisos, type AcaoDoAviso } from '../../ui/avisos';
import { Dialogo } from '../../ui/dialogo';
import { EscalaUso } from '../../ui/escala-uso';
import { Folha } from '../../ui/folha';
import { Icone } from '../../ui/icone';
import { corIntensidade } from '../../ui/intensidade';
import { ListaHabilidades, type AlternarHabilidade } from '../../ui/lista-habilidades';
import { PosicaoHistorico } from '../historico/posicao-historico';
import { DiaLeitura } from './dia-leitura';
import { GravacaoDoDia, type EstadoGravacao } from './gravacao-do-dia';

/** Edição na janela (hoje e até 6 dias atrás); leitura fora dela. */
export type ModoDoDia = 'edicao' | 'leitura';

/** Aviso quando a página aberta sai da janela de edição (virada do dia). */
export const AVISO_SAIU_DA_JANELA = 'Este dia saiu do período de edição. O que você escreveu foi salvo.';

/**
 * Anúncio ao trocar de dia pelo seletor ou pelos botões do fim:
 * "Quinta, 27 de novembro. Só leitura." / "Sábado, 6 de dezembro. Dá para editar."
 */
export function anuncioDoDia(data: string, hoje: string): string {
  const ano = data.slice(0, 4);
  const dia = ano === hoje.slice(0, 4) ? formatarDataLonga(data) : `${formatarDataLonga(data)} de ${ano}`;
  return `${dia}. ${podeEditarDia(data, hoje) ? 'Dá para editar.' : 'Só leitura.'}`;
}

/** Mudança ainda não gravada (estado otimista), para o dia da URL. */
interface Pendente<T> {
  data: string;
  valor: T;
}

export interface LinhaDoDia {
  comportamento: Comportamento;
  /** Registro vigente do dia; sem ele, a linha está desmarcada. */
  registro: Registro | undefined;
  marcado: boolean;
  /** Só para linha marcada. */
  estado: EstadoDaLinha | null;
  /** "Impulso 3 · agiu: Não", só quando a linha está completa. */
  resumo: string;
  /** "Você agiu?" só aparece com nota acima de 0. */
  perguntaAcao: boolean;
  /** Linha com nota ou "agiu?": desmarcar pergunta antes. */
  temResposta: boolean;
  /** "Me matar" com impulso alto: o CVV fica logo abaixo da linha. */
  apoio: boolean;
  /** Oculto do registro, mas na página porque o dia já tem resposta dele. */
  oculto: boolean;
}

/** "Anotação apagada." some sozinho depois disso (dá tempo de chegar ao Desfazer pelo teclado). */
export const DURACAO_AVISO_APAGADA_MS = 10_000;

/** Ao sair da página, espera a gravação pendente no máximo isso antes de perguntar. */
export const LIMITE_ESPERA_SAIDA_MS = 2_000;

/** O contador de caracteres da anotação aparece a partir daqui. */
export const CONTADOR_ANOTACAO_A_PARTIR = 3600;

/** "Nada marcado", "1 marcado", "2 marcados · 3 habilidades". */
export function contagemDoRodape(marcados: number, habilidades: number): string {
  const base = marcados === 0 ? 'Nada marcado' : `${marcados} ${marcados === 1 ? 'marcado' : 'marcados'}`;
  if (!habilidades) return base;
  return `${base} · ${habilidades} ${habilidades === 1 ? 'habilidade' : 'habilidades'}`;
}

/** Texto do estado de gravação no rodapé. */
export function textoDoEstado(estado: EstadoGravacao): string {
  if (estado === 'salvando') return 'Salvando…';
  if (estado === 'erro') return 'Não foi salvo';
  return 'Salvo neste celular';
}

/**
 * Aviso ao concluir: "Dia registrado." (hoje), "Sábado, 17 out registrado." (dia
 * anterior) ou, com linhas incompletas, quantas faltam e até quando dá para
 * completar. Sem tom de erro.
 */
export function mensagemDeConclusao(data: string, hoje: string, incompletas: number): string {
  if (incompletas > 0) {
    const quantas = incompletas === 1 ? '1 comportamento' : `${incompletas} comportamentos`;
    return `Dia registrado. Falta a nota de ${quantas}, dá para completar até ${formatarDiaCurto(ultimoDiaEditavel(data))}.`;
  }
  return data === hoje
    ? 'Dia registrado.'
    : `${NOMES_DIAS_CURTOS[diaDaSemana(data)]}, ${formatarDiaMes(data)} registrado.`;
}

/** Id do botão de marcar da linha (alvo do `?c=` e do foco). */
export const idMarca = (comportamentoId: string) => `marca-${comportamentoId}`;

/** Id do grupo "Impulso" da linha (alvo do foco ao criar um comportamento-alvo). */
export const idImpulso = (comportamentoId: string) => `impulso-${comportamentoId}`;

@Component({
  selector: 'cd-dia',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    RouterLink,
    ApoioDestaque,
    DiaLeitura,
    Dialogo,
    EscalaUso,
    Folha,
    Icone,
    ListaHabilidades,
  ],
  providers: [GravacaoDoDia],
  templateUrl: './dia.html',
  styleUrl: './dia.scss',
})
export class DiaPagina implements AfterViewInit, SaidaConfirmavel {
  private readonly store = inject(CartaoStore);
  private readonly router = inject(Router);
  private readonly avisos = inject(Avisos);
  private readonly gravacao = inject(GravacaoDoDia);
  private readonly documento = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly location = inject(Location);
  private readonly posicao = inject(PosicaoHistorico);

  /** Parâmetro da rota (`AAAA-MM-DD`), já validado pela guarda. */
  readonly data = input.required<string>();
  /** `?c=<id>`: linha para rolar e focar ao abrir (links antigos `/item/:id`). */
  readonly c = input<string>();
  /** `?novo=1`: abre a folha "Novo comportamento-alvo" (links antigos `/novo`). */
  readonly novo = input<string>();
  /** `?origem=historico`: aberta pelo Histórico; o voltar leva de volta a ele, no mesmo ponto. */
  readonly origem = input<string>();

  protected readonly vemDoHistorico = computed(() => this.origem() === 'historico');
  /** "Dia anterior" / "Próximo dia" no fim da página: em leitura e quando veio do Histórico. */
  protected readonly mostrarFimDaPagina = computed(() => this.vemDoHistorico() || this.modo() === 'leitura');

  protected readonly hoje = this.store.hoje;
  protected readonly rotuloDia = computed(() => {
    const d = this.data();
    const distancia = diferencaEmDias(d, this.hoje());
    const sufixo = distancia === 0 ? ' · hoje' : distancia === 1 ? ' · ontem' : '';
    return `${NOMES_DIAS[diaDaSemana(d)]}, ${formatarDiaMes(d)}${sufixo}`;
  });
  /** Pela data e por hoje: como `hoje` é um sinal, a virada do dia muda o modo sozinha. */
  private readonly modoDaData = computed<ModoDoDia>(() =>
    podeEditarDia(this.data(), this.hoje()) ? 'edicao' : 'leitura',
  );
  /**
   * Modo mostrado. Quando o dia aberto sai da janela (virada do dia), a página
   * continua em edição até a anotação pendente ser gravada; só então passa a
   * leitura, com aviso (RN18). Trocando de data, segue o modo da data na hora.
   */
  protected readonly modo = linkedSignal<{ data: string; modo: ModoDoDia }, ModoDoDia>({
    source: () => ({ data: this.data(), modo: this.modoDaData() }),
    computation: (atual, anterior) =>
      anterior && anterior.source.data === atual.data && anterior.value === 'edicao' && atual.modo === 'leitura'
        ? 'edicao'
        : atual.modo,
  });
  private saindoDaJanela = false;
  private readonly tituloH1 = viewChild<ElementRef<HTMLElement>>('tituloH1');

  protected readonly titulo = computed(() => {
    const d = this.data();
    if (this.modo() === 'edicao') return tituloDoDia(d, this.hoje());
    const ano = d.slice(0, 4);
    return ano === this.hoje().slice(0, 4) ? formatarDataLonga(d) : `${formatarDataLonga(d)} de ${ano}`;
  });
  protected readonly ehPassado = computed(() => this.data() < this.hoje());
  protected readonly editavelAte = computed(() => formatarDiaCurto(ultimoDiaEditavel(this.data())));
  /** Na janela, até 6 dias atrás; fora dela, até o começo do diário. */
  protected readonly podeVoltar = computed(() => {
    const anterior = somarDias(this.data(), -1);
    return podeEditarDia(anterior, this.hoje()) || anterior >= this.store.primeiroDia();
  });
  protected readonly podeAvancar = computed(() => this.data() < this.hoje());
  protected readonly podeAdicionarAlvo = this.store.podeAdicionarAlvo;

  private readonly registros = computed(
    () => new Map(registrosDoDia(this.store.indice(), this.data()).map((r) => [r.comportamentoId, r])),
  );

  protected readonly grupos = computed(() => {
    const registros = this.registros();
    const linhas: LinhaDoDia[] = visiveisNoDia(this.store.comportamentos(), this.data(), new Set(registros.keys())).map(
      (c) => montarLinha(c, registros.get(c.id)),
    );
    return [
      { titulo: 'Impulsos', alvos: false, linhas: linhas.filter((l) => l.comportamento.tipo === 'impulso') },
      { titulo: 'Comportamentos-alvo', alvos: true, linhas: linhas.filter((l) => l.comportamento.tipo === 'alvo') },
    ];
  });
  protected readonly marcados = computed(() => this.registros().size);
  protected readonly telefoneTerapeuta = this.store.telefoneTerapeuta;
  protected readonly intensidades = Array.from({ length: INTENSIDADE_MAX + 1 }, (_, v) => ({
    v,
    cor: corIntensidade(v),
  }));
  protected readonly idMarca = idMarca;
  protected readonly idImpulso = idImpulso;
  /** Texto da região `aria-live` da página (marcar, apoio). */
  protected readonly anuncio = signal('');

  /* Habilidades e H do dia */

  protected readonly rotuloHoje = computed(() => (this.data() === this.hoje() ? 'hoje' : 'neste dia'));
  private readonly consolidado = computed(() => this.store.diaConsolidado(this.data()));
  /** Toques ainda gravando, por habilidade; aparecem na hora e voltam se a gravação falhar. */
  private readonly habilidadesPendentes = signal<Pendente<AlternarHabilidade>[]>([]);
  private readonly usoPendente = signal<Pendente<number | null> | null>(null);
  /** As gravações do dia vão uma de cada vez: cada uma parte do estado já gravado pela anterior. */
  private fila: Promise<unknown> = Promise.resolve();

  protected readonly habilidades = computed(() => {
    const marcadas = new Set(this.consolidado().habilidades);
    for (const p of this.habilidadesPendentes()) {
      if (p.data !== this.data()) continue;
      if (p.valor.marcada) marcadas.add(p.valor.id);
      else marcadas.delete(p.valor.id);
    }
    return [...marcadas];
  });
  protected readonly uso = computed(() => {
    const p = this.usoPendente();
    return p && p.data === this.data() ? p.valor : this.consolidado().usoHabilidade;
  });
  protected readonly formatoAntigo = computed(() => this.consolidado().formatoAntigo);

  /* Folha "Novo comportamento-alvo" */

  protected readonly folhaNovo = signal(false);
  protected readonly nomeNovo = signal('');
  protected readonly erroNovo = signal('');
  protected readonly criandoAlvo = signal(false);
  private readonly botaoNovo = viewChild<ElementRef<HTMLButtonElement>>('botaoNovo');
  /** Ao fechar a folha, o foco volta ao botão que a abriu (ou, no limite de alvos, ao texto que o substitui). */
  protected readonly focoDeVoltaNovo = (): HTMLElement | null =>
    this.botaoNovo()?.nativeElement ?? this.documento.getElementById('limite-alvos');

  protected readonly desmarcando = signal<Comportamento | null>(null);
  protected readonly concluindo = signal(false);

  /* Rodapé */

  protected readonly contagem = computed(() => contagemDoRodape(this.marcados(), this.habilidades().length));
  protected readonly estadoGravacao = this.gravacao.estado;
  protected readonly textoEstado = computed(() => textoDoEstado(this.estadoGravacao()));

  /* Anotação do dia */

  protected readonly anotacaoMax = ANOTACAO_MAX;
  private readonly campoAnotacao = viewChild<ElementRef<HTMLTextAreaElement>>('campoAnotacao');
  private readonly anotacaoGravada = computed(() => this.store.indice().diasPorData.get(this.data())?.anotacao ?? '');
  /**
   * Texto da tela enquanto a pessoa edita (do foco até a gravação confirmar,
   * ou até a falha ser resolvida). Com ele, uma mudança de outra aba não
   * sobrescreve o campo; sem ele, vale o que está gravado.
   */
  private readonly rascunho = signal<{ data: string; texto: string } | null>(null);
  protected readonly focoNaAnotacao = signal(false);
  protected readonly anotacao = computed(() => {
    const r = this.rascunho();
    return r && r.data === this.data() ? r.texto : this.anotacaoGravada();
  });
  protected readonly mostrarContador = computed(() => this.anotacao().length >= CONTADOR_ANOTACAO_A_PARTIR);
  protected readonly textoContador = computed(
    () => `${this.anotacao().length.toLocaleString('pt-BR')} de ${ANOTACAO_MAX.toLocaleString('pt-BR')} caracteres`,
  );
  protected readonly descricaoAnotacao = computed(() =>
    this.mostrarContador() ? 'ajuda-anotacao contador-anotacao' : 'ajuda-anotacao',
  );
  /** Aviso "Anotação apagada." aberto, para fechar quando a pessoa volta a digitar. */
  private avisoApagada: number | null = null;
  /** Aviso de falha de gravação aberto. */
  private avisoFalha: number | null = null;
  protected readonly confirmandoSaida = signal(false);
  private respostaSaida: ((sair: boolean) => void) | null = null;

  constructor() {
    // Cada falha nova mostra o aviso fixo; resolvida a falha, ele sai.
    effect(() => {
      const falhas = this.gravacao.falhasRegistradas();
      const temFalha = this.gravacao.temFalha();
      untracked(() => {
        if (temFalha && falhas > 0) this.mostrarFalha();
        else this.fecharFalha();
      });
    });
    // O dia aberto saiu da janela: grava o que estava pendente e só então passa a leitura.
    // Com falha de gravação, continua em edição (o texto e o "Tentar de novo" seguem na tela);
    // resolvida a falha, este efeito roda de novo e passa a leitura.
    effect(() => {
      if (this.modo() !== 'edicao' || this.modoDaData() !== 'leitura' || this.gravacao.temFalha()) return;
      untracked(() => void this.sairDaJanela());
    });
    // Veio do Histórico: cada dia aberto vira o ponto da lista para onde o voltar leva.
    effect(() => {
      if (this.vemDoHistorico()) this.posicao.lembrarDia(this.data());
    });
    inject(DestroyRef).onDestroy(() => {
      this.fecharApagada();
      this.fecharFalha();
    });
  }

  ngAfterViewInit(): void {
    const id = this.c();
    if (id) this.irParaLinha(id);
    if (this.novo() === '1') void this.abrirNovoPeloLink();
  }

  private async sairDaJanela(): Promise<void> {
    if (this.saindoDaJanela) return;
    this.saindoDaJanela = true;
    const data = this.data();
    try {
      await this.gravacao.descarregar();
    } finally {
      this.saindoDaJanela = false;
    }
    // Não gravou: nada de "foi salvo". A página fica em edição até a falha ser resolvida.
    if (this.data() !== data || this.modoDaData() !== 'leitura' || this.gravacao.temFalha()) return;
    this.folhaNovo.set(false);
    this.desmarcando.set(null);
    this.focoNaAnotacao.set(false);
    this.modo.set('leitura');
    this.avisos.info(AVISO_SAIU_DA_JANELA);
    // O campo em foco saiu da tela: o foco vai para o título, não se perde no corpo da página.
    afterNextRender(
      () => {
        const ativo = this.documento.activeElement;
        if (!ativo || ativo === this.documento.body) this.tituloH1()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  /** `?novo=1` sai da URL (recarregar não reabre) e a folha abre, se ainda couber um alvo. */
  private async abrirNovoPeloLink(): Promise<void> {
    try {
      await this.router.navigate([], { queryParams: { novo: null }, queryParamsHandling: 'merge', replaceUrl: true });
    } catch (erro) {
      console.error(erro);
    }
    this.abrirNovo();
  }

  abrirNovo(): void {
    if (!this.podeAdicionarAlvo() || this.modo() !== 'edicao') return;
    this.nomeNovo.set('');
    this.erroNovo.set('');
    this.folhaNovo.set(true);
  }

  fecharNovo(): void {
    this.folhaNovo.set(false);
  }

  digitarNomeNovo(evento: Event): void {
    this.nomeNovo.set((evento.target as HTMLInputElement).value);
    this.erroNovo.set('');
  }

  /** Cria o alvo já marcado no dia (sem nota); a linha nova recebe o foco no grupo "Impulso". */
  async adicionarAlvo(evento?: Event): Promise<void> {
    evento?.preventDefault();
    if (this.criandoAlvo()) return;
    const erro = validarNomeComportamento(this.nomeNovo(), this.store.comportamentos());
    if (erro) {
      this.erroNovo.set(erro);
      return;
    }
    this.criandoAlvo.set(true);
    try {
      const alvo = await this.store.criarAlvo(this.nomeNovo(), this.data(), { ...RESPOSTA_MARCADA });
      this.folhaNovo.set(false);
      // Depois da folha devolver o foco ao botão: o foco segue para a linha nova.
      afterNextRender(() => this.documento.getElementById(idImpulso(alvo.id))?.focus(), { injector: this.injector });
    } catch (erro) {
      if (erro instanceof ErroDeValidacao) this.erroNovo.set(erro.message);
      else this.avisos.falha(erro);
    } finally {
      this.criandoAlvo.set(false);
    }
  }

  /**
   * Troca de dia sem empilhar no histórico do navegador (o voltar não refaz dia
   * por dia) e mantendo `?origem=historico`. Anuncia a data e o modo; pelos
   * botões do fim, leva o foco ao título do novo dia.
   */
  async irPara(delta: number, focarTitulo = false): Promise<void> {
    const destino = somarDias(this.data(), delta);
    let foi = false;
    try {
      foi = await this.router.navigate(['/dia', destino], { replaceUrl: true, queryParamsHandling: 'preserve' });
    } catch (erro) {
      console.error(erro);
    }
    if (!foi) return;
    this.anunciar(anuncioDoDia(destino, this.hoje()));
    if (focarTitulo) {
      afterNextRender(() => this.tituloH1()?.nativeElement.focus(), { injector: this.injector });
    }
  }

  /**
   * Volta ao Histórico. Aberta por ele, volta a entrada do navegador (uma vez
   * só, graças ao `replaceUrl`); sem entrada anterior do app (link aberto
   * direto, PWA recém-aberto), navega para `/historico` em vez de fechar o app.
   */
  voltarAoHistorico(): void {
    const estado = this.documento.defaultView?.history.state as { navigationId?: number } | null | undefined;
    if (this.vemDoHistorico() && (estado?.navigationId ?? 0) > 1) this.location.back();
    else void this.router.navigateByUrl('/historico');
  }

  /** Marca na hora; linha com nota ou "agiu?" pergunta antes de desmarcar. */
  async alternar(linha: LinhaDoDia): Promise<void> {
    const { comportamento: c } = linha;
    if (linha.marcado) {
      if (linha.temResposta) this.desmarcando.set(c);
      else await this.gravar(() => this.store.limparResposta(this.data(), c.id), c.id);
      return;
    }
    this.anunciar(`${c.nome} marcado. Escolha a nota do impulso.`);
    await this.gravar(() => this.store.marcarComportamento(this.data(), c.id), c.id);
  }

  /** Tocar na nota já escolhida tira a nota. */
  async escolherImpulso(linha: LinhaDoDia, valor: number): Promise<void> {
    const { comportamento: c, registro } = linha;
    const nova = registro?.intensidade === valor ? null : valor;
    const data = this.data();
    // Saindo do 0 (que grava "agiu: Não"), a pergunta volta sem resposta marcada.
    const ok = await this.gravar(
      () =>
        registro?.intensidade === 0 && nova !== null && nova > 0
          ? this.store.salvarResposta(data, c.id, { intensidade: nova, seguiu: null })
          : this.store.responderImpulso(data, c.id, nova),
      c.id,
    );
    if (ok && !linha.apoio && nova !== null && exigeApoio({ intensidade: nova }, c)) {
      this.anunciar(`Apoio disponível logo abaixo de ${c.nome}.`);
    }
  }

  async escolherAcao(linha: LinhaDoDia, valor: boolean): Promise<void> {
    await this.gravar(
      () => this.store.responderAcao(this.data(), linha.comportamento.id, valor),
      linha.comportamento.id,
    );
  }

  async confirmarDesmarcar(): Promise<void> {
    const c = this.desmarcando();
    this.desmarcando.set(null);
    if (!c) return;
    await this.gravar(() => this.store.limparResposta(this.data(), c.id), c.id);
  }

  /**
   * Toques da linha passam pela gravação da página (estado e "tentar de novo").
   * A chave é a linha do dia: um toque novo nela descarta a falha antiga.
   */
  private async gravar(acao: () => Promise<void>, comportamentoId: string): Promise<boolean> {
    // A falha aparece no rodapé e no aviso fixo (com "Tentar de novo").
    return this.gravacao.executar(acao, `${this.data()}|${comportamentoId}`);
  }

  focarAnotacao(): void {
    this.focoNaAnotacao.set(true);
    // A partir daqui, o campo não muda por fora (outra aba) enquanto estiver em foco.
    if (!this.rascunho() || this.rascunho()?.data !== this.data()) {
      this.rascunho.set({ data: this.data(), texto: this.anotacao() });
    }
  }

  digitarAnotacao(evento: Event): void {
    const campo = evento.target as HTMLTextAreaElement;
    this.escreverAnotacao(campo.value);
    this.ajustarAltura(campo);
  }

  async sairDaAnotacao(): Promise<void> {
    this.focoNaAnotacao.set(false);
    await this.gravacao.descarregar();
    // Gravado (e sem foco de novo): volta a valer o que está no banco, inclusive de outra aba.
    if (!this.focoNaAnotacao() && this.gravacao.textoPendente() === null) this.rascunho.set(null);
  }

  private escreverAnotacao(texto: string): void {
    const data = this.data();
    const anterior = this.anotacao();
    this.rascunho.set({ data, texto });
    this.gravacao.anotar(data, texto);
    if (texto === '' && anterior !== '') {
      this.fecharApagada();
      this.avisoApagada = this.avisos.info(
        'Anotação apagada.',
        { rotulo: 'Desfazer', executar: () => this.desfazerApagar(data, anterior) },
        DURACAO_AVISO_APAGADA_MS,
      );
    } else if (texto !== '') {
      this.fecharApagada();
    }
  }

  private desfazerApagar(data: string, texto: string): void {
    this.avisoApagada = null;
    if (data !== this.data()) return;
    this.rascunho.set({ data, texto });
    this.gravacao.anotar(data, texto);
    const campo = this.campoAnotacao()?.nativeElement;
    if (campo) {
      campo.value = texto;
      this.ajustarAltura(campo);
      campo.focus();
    }
  }

  private fecharApagada(): void {
    if (this.avisoApagada === null) return;
    this.avisos.fechar(this.avisoApagada);
    this.avisoApagada = null;
  }

  /** Cresce com o texto onde `field-sizing: content` não existe. */
  private ajustarAltura(campo: HTMLTextAreaElement): void {
    if (globalThis.CSS?.supports?.('field-sizing', 'content')) return;
    campo.style.height = 'auto';
    if (campo.scrollHeight) campo.style.height = `${campo.scrollHeight}px`;
  }

  /* Falha de gravação */

  /**
   * Mostra o aviso fixo de falha. Com a falha continuando (cada pausa na
   * digitação tenta de novo e falha de novo), o aviso aberto fica como está:
   * o `role="alert"` não relê a frase e o foco em "Tentar de novo" não se
   * perde. Só ganha "Copiar anotação" se a anotação passou a ter texto.
   */
  private mostrarFalha(): void {
    const acoes: AcaoDoAviso[] = [{ rotulo: 'Tentar de novo', executar: () => void this.tentarDeNovo() }];
    if (this.anotacao()) {
      // Copiar não resolve a falha: o aviso continua.
      acoes.push({ rotulo: 'Copiar anotação', executar: () => void this.copiarAnotacao(), fechar: false });
    }
    if (this.avisoFalha !== null && this.avisos.aberto(this.avisoFalha)) {
      const atual = this.avisos.lista().find((a) => a.id === this.avisoFalha);
      if (atual && atual.acoes.length !== acoes.length) this.avisos.trocarAcoes(this.avisoFalha, acoes);
      return;
    }
    this.avisoFalha = this.avisos.alerta(
      'Não deu para salvar neste celular. O que você escreveu continua aqui.',
      acoes,
    );
  }

  private fecharFalha(): void {
    if (this.avisoFalha === null) return;
    this.avisos.fechar(this.avisoFalha);
    this.avisoFalha = null;
  }

  async tentarDeNovo(): Promise<void> {
    this.fecharFalha();
    await this.gravacao.tentarDeNovo();
  }

  async copiarAnotacao(): Promise<void> {
    try {
      await this.documento.defaultView?.navigator.clipboard.writeText(this.anotacao());
      this.avisos.info('Anotação copiada.');
    } catch (erro) {
      console.error(erro);
      this.avisos.erro('Não deu para copiar a anotação.');
    }
  }

  /** Guarda de saída: com falha pendente, pergunta antes de sair. */
  async podeSair(): Promise<boolean> {
    // Uma transação do IndexedDB pendurada (já visto no Safari) não pode prender a tela:
    // passado o limite, o que não terminou conta como falha pendente e a pessoa decide.
    let limite: ReturnType<typeof setTimeout> | undefined;
    const descarga = this.gravacao.descarregar();
    const terminou = await Promise.race([
      descarga.then(() => true),
      new Promise<boolean>((r) => (limite = setTimeout(() => r(false), LIMITE_ESPERA_SAIDA_MS))),
    ]);
    clearTimeout(limite);
    if (terminou && !this.gravacao.temFalha()) return true;
    this.respostaSaida?.(false);
    this.confirmandoSaida.set(true);
    const resposta = new Promise<boolean>((resolver) => (this.respostaSaida = resolver));
    if (!terminou) {
      // A gravação pendurada ainda pode terminar bem: aí não há mais nada sem salvar, e a saída segue.
      const pergunta = this.respostaSaida;
      void descarga.then(() => {
        if (this.respostaSaida === pergunta && !this.gravacao.temFalha()) this.responderSaida(true);
      });
    }
    return resposta;
  }

  responderSaida(sair: boolean): void {
    this.confirmandoSaida.set(false);
    const resolver = this.respostaSaida;
    this.respostaSaida = null;
    if (sair) this.fecharFalha();
    resolver?.(sair);
  }

  private anunciar(texto: string): void {
    // Limpa antes, para o leitor repetir a mesma frase quando ela se repete.
    this.anuncio.set('');
    queueMicrotask(() => this.anuncio.set(texto));
  }

  /** Rola até a linha (sem `smooth` com movimento reduzido) e foca o botão de marcar. */
  private irParaLinha(comportamentoId: string): void {
    const botao = this.documento.getElementById(idMarca(comportamentoId));
    if (!botao) return;
    const reduzido = this.documento.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
    botao.scrollIntoView?.({ block: 'center', behavior: reduzido ? 'auto' : 'smooth' });
    botao.focus({ preventScroll: true });
  }

  alternarHabilidade(mudanca: AlternarHabilidade): Promise<void> {
    const data = this.data();
    const pendente: Pendente<AlternarHabilidade> = { data, valor: mudanca };
    this.habilidadesPendentes.update((l) => [...l, pendente]);
    return this.enfileirar(async () => {
      try {
        await this.store.marcarHabilidadeDoDia(data, mudanca.id, mudanca.marcada);
      } catch (erro) {
        console.error(erro);
        this.avisos.erro('Não deu para salvar a habilidade. Tente de novo.');
      } finally {
        this.habilidadesPendentes.update((l) => l.filter((p) => p !== pendente));
      }
    });
  }

  responderUso(valor: number | null): Promise<void> {
    const data = this.data();
    const anterior = this.uso();
    const pendente: Pendente<number | null> = { data, valor };
    this.usoPendente.set(pendente);
    return this.enfileirar(async () => {
      try {
        await this.store.responderUsoDoDia(data, valor);
        if (valor === null && anterior !== null) {
          this.avisos.info('Resposta da escala apagada.', {
            rotulo: 'Desfazer',
            executar: () => void this.desfazerLimpeza(data, anterior),
          });
        }
      } catch (erro) {
        console.error(erro);
        this.avisos.erro('Não deu para salvar a resposta da escala. Tente de novo.');
      } finally {
        if (this.usoPendente() === pendente) this.usoPendente.set(null);
      }
    });
  }

  private async desfazerLimpeza(data: string, valor: number): Promise<void> {
    await this.enfileirar(async () => {
      try {
        await this.store.responderUsoDoDia(data, valor);
      } catch (erro) {
        console.error(erro);
        this.avisos.erro('Não deu para salvar a resposta da escala. Tente de novo.');
      }
    });
  }

  private enfileirar(tarefa: () => Promise<void>): Promise<void> {
    const proxima = this.fila.then(tarefa);
    this.fila = proxima.catch(() => undefined);
    return proxima;
  }

  async concluir(): Promise<void> {
    if (this.concluindo()) return;
    this.concluindo.set(true);
    try {
      const d = this.data();
      await this.store.concluirDia(d);
      this.avisos.info(mensagemDeConclusao(d, this.hoje(), incompletasDoDia(this.store.indice(), d)));
      await this.router.navigateByUrl('/hoje');
    } catch (erro) {
      this.avisos.falha(erro);
    } finally {
      this.concluindo.set(false);
    }
  }
}

export function montarLinha(c: Comportamento, r: Registro | undefined): LinhaDoDia {
  const estado = r ? estadoDaLinha(r) : null;
  return {
    comportamento: c,
    registro: r,
    marcado: !!r,
    estado,
    resumo: estado === 'completa' ? resumirResposta(r) : '',
    perguntaAcao: !!r && podeResponderSeguiu(r),
    temResposta: !!r && (r.intensidade !== null || r.seguiu !== null),
    apoio: !!r && exigeApoio(r, c),
    oculto: estaOculto(c),
  };
}
