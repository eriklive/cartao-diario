import { DOCUMENT } from '@angular/common';
import { AfterViewInit, ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { INTENSIDADE_MAX, type Comportamento, type Registro } from '@cartao/shared/models';
import {
  NOMES_DIAS,
  diaDaSemana,
  diferencaEmDias,
  estaOculto,
  estadoDaLinha,
  exigeApoio,
  formatarDiaMes,
  podeEditarDia,
  podeResponderSeguiu,
  registrosDoDia,
  resumirResposta,
  somarDias,
  tituloDoDia,
  visiveisNoDia,
  type EstadoDaLinha,
} from '@cartao/shared/domain';
import { CartaoStore } from '../../core/dados/cartao-store';
import { ApoioDestaque } from '../../ui/apoio';
import { Avisos } from '../../ui/avisos';
import { Dialogo } from '../../ui/dialogo';
import { EscalaUso } from '../../ui/escala-uso';
import { Icone } from '../../ui/icone';
import { corIntensidade } from '../../ui/intensidade';
import { ListaHabilidades, type AlternarHabilidade } from '../../ui/lista-habilidades';
import { GravacaoDoDia } from './gravacao-do-dia';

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

/** Id do botão de marcar da linha (alvo do `?c=` e do foco). */
export const idMarca = (comportamentoId: string) => `marca-${comportamentoId}`;

@Component({
  selector: 'cd-dia',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ApoioDestaque, Dialogo, EscalaUso, Icone, ListaHabilidades],
  providers: [GravacaoDoDia],
  templateUrl: './dia.html',
  styleUrl: './dia.scss',
})
export class DiaPagina implements AfterViewInit {
  private readonly store = inject(CartaoStore);
  private readonly router = inject(Router);
  private readonly avisos = inject(Avisos);
  private readonly gravacao = inject(GravacaoDoDia);
  private readonly documento = inject(DOCUMENT);

  /** Parâmetro da rota (`AAAA-MM-DD`), já validado pela guarda. */
  readonly data = input.required<string>();
  /** `?c=<id>`: linha para rolar e focar ao abrir (links antigos `/item/:id`). */
  readonly c = input<string>();

  protected readonly hoje = this.store.hoje;
  protected readonly rotuloDia = computed(() => {
    const d = this.data();
    const distancia = diferencaEmDias(d, this.hoje());
    const sufixo = distancia === 0 ? ' · hoje' : distancia === 1 ? ' · ontem' : '';
    return `${NOMES_DIAS[diaDaSemana(d)]}, ${formatarDiaMes(d)}${sufixo}`;
  });
  protected readonly titulo = computed(() => tituloDoDia(this.data(), this.hoje()));
  protected readonly ehPassado = computed(() => this.data() < this.hoje());
  protected readonly podeVoltar = computed(() => podeEditarDia(somarDias(this.data(), -1), this.hoje()));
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

  protected readonly desmarcando = signal<Comportamento | null>(null);
  protected readonly concluindo = signal(false);

  ngAfterViewInit(): void {
    const id = this.c();
    if (id) this.irParaLinha(id);
  }

  irPara(delta: number): void {
    void this.router.navigate(['/dia', somarDias(this.data(), delta)], { replaceUrl: true });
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
    const ok = await this.gravacao.executar(acao, `${this.data()}|${comportamentoId}`);
    if (!ok) this.avisos.erro('Não foi possível salvar. Tente de novo.');
    return ok;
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
      await this.store.concluirDia(this.data());
      const d = this.data();
      this.avisos.info(
        d === this.hoje() ? 'Dia registrado.' : `${NOMES_DIAS[diaDaSemana(d)]}, ${formatarDiaMes(d)} registrado.`,
      );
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
