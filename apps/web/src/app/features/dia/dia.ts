import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Comportamento } from '@cartao/shared/models';
import {
  NOMES_DIAS,
  diaDaSemana,
  diferencaEmDias,
  estaOculto,
  formatarDiaMes,
  podeEditarDia,
  registrosDoDia,
  resumirResposta,
  somarDias,
  tituloDoDia,
  visiveisNoDia,
} from '@cartao/shared/domain';
import { CartaoStore } from '../../core/dados/cartao-store';
import { Avisos } from '../../ui/avisos';
import { Dialogo } from '../../ui/dialogo';
import { EscalaUso } from '../../ui/escala-uso';
import { Icone } from '../../ui/icone';
import { ListaHabilidades, type AlternarHabilidade } from '../../ui/lista-habilidades';

/** Mudança ainda não gravada (estado otimista), para o dia da URL. */
interface Pendente<T> {
  data: string;
  valor: T;
}

interface Linha {
  comportamento: Comportamento;
  marcado: boolean;
  resumo: string;
  /** Oculto do registro, mas na página porque o dia já tem resposta dele. */
  oculto: boolean;
}

@Component({
  selector: 'cd-dia',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Dialogo, EscalaUso, Icone, ListaHabilidades],
  templateUrl: './dia.html',
  styleUrl: './dia.scss',
})
export class DiaPagina {
  private readonly store = inject(CartaoStore);
  private readonly router = inject(Router);
  private readonly avisos = inject(Avisos);

  /** Parâmetro da rota (`AAAA-MM-DD`), já validado pela guarda. */
  readonly data = input.required<string>();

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
    const linhas: Linha[] = visiveisNoDia(this.store.comportamentos(), this.data(), new Set(registros.keys())).map(
      (c) => {
        const r = registros.get(c.id);
        return { comportamento: c, marcado: !!r, resumo: resumirResposta(r), oculto: estaOculto(c) };
      },
    );
    return [
      { titulo: 'Impulsos', alvos: false, linhas: linhas.filter((l) => l.comportamento.tipo === 'impulso') },
      { titulo: 'Comportamentos-alvo', alvos: true, linhas: linhas.filter((l) => l.comportamento.tipo === 'alvo') },
    ];
  });
  protected readonly marcados = computed(() => this.registros().size);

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

  irPara(delta: number): void {
    void this.router.navigate(['/dia', somarDias(this.data(), delta)], { replaceUrl: true });
  }

  abrir(c: Comportamento): void {
    void this.router.navigate(['/dia', this.data(), 'item', c.id]);
  }

  alternar(linha: Linha): void {
    if (linha.marcado) this.desmarcando.set(linha.comportamento);
    else this.abrir(linha.comportamento);
  }

  async confirmarDesmarcar(): Promise<void> {
    const c = this.desmarcando();
    this.desmarcando.set(null);
    if (!c) return;
    try {
      await this.store.limparResposta(this.data(), c.id);
    } catch (erro) {
      this.avisos.falha(erro);
    }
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
