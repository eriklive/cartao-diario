import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ESCALA_USO_HABILIDADE, type Comportamento, type Registro } from '@cartao/shared/models';
import {
  estadoDaLinha,
  exigeApoio,
  formatarDiaMes,
  registrosDoDia,
  ultimoDiaEditavel,
  visiveisNoDia,
} from '@cartao/shared/domain';
import { CartaoStore } from '../../core/dados/cartao-store';
import { ApoioCvv, ApoioDestaque, TITULO_APOIO_RELEITURA } from '../../ui/apoio';
import { SeloIntensidade } from '../../ui/intensidade';
import { ListaHabilidades } from '../../ui/lista-habilidades';

export interface LinhaDeLeitura {
  id: string;
  /** Nota do impulso; `null` = marcado sem nota ("–", nunca 0). */
  intensidade: number | null;
  /** "Me ferir · agiu: Não", "Me ferir · sem nota". */
  texto: string;
  /** "Me matar" com impulso alto: o destaque do CVV fica logo abaixo. */
  apoio: boolean;
}

/** Texto da linha em leitura. Nada de 0 inventado: sem nota é "sem nota". */
export function textoDaLinhaDeLeitura(nome: string, r: Registro): string {
  const estado = estadoDaLinha(r);
  if (estado === 'sem-nota') return `${nome} · sem nota`;
  if (estado === 'sem-acao') return `${nome} · agiu: Não respondido`;
  return `${nome} · agiu: ${r.seguiu ? 'Sim' : 'Não'}`;
}

export function montarLinhaDeLeitura(c: Comportamento, r: Registro): LinhaDeLeitura {
  return {
    id: c.id,
    intensidade: r.intensidade,
    texto: textoDaLinhaDeLeitura(c.nome, r),
    apoio: exigeApoio(r, c),
  };
}

/**
 * Vista de leitura de um dia fora da janela de edição (L1 da UX da #14).
 * Só texto: nenhum controle que altere dados. Reusada pelo Histórico (#17).
 */
@Component({
  selector: 'cd-dia-leitura',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ApoioCvv, ApoioDestaque, ListaHabilidades, SeloIntensidade],
  templateUrl: './dia-leitura.html',
  styleUrl: './dia-leitura.scss',
})
export class DiaLeitura {
  private readonly store = inject(CartaoStore);

  /** `AAAA-MM-DD`. */
  readonly data = input.required<string>();

  protected readonly editavelAte = computed(() => formatarDiaMes(ultimoDiaEditavel(this.data())));
  protected readonly telefoneTerapeuta = this.store.telefoneTerapeuta;
  /** Reler um dia difícil pode mexer com a pessoa: o destaque abre com isso. */
  protected readonly tituloApoio = TITULO_APOIO_RELEITURA;

  protected readonly linhas = computed(() => {
    const registros = new Map(registrosDoDia(this.store.indice(), this.data()).map((r) => [r.comportamentoId, r]));
    return visiveisNoDia(this.store.comportamentos(), this.data(), new Set(registros.keys())).flatMap((c) => {
      const r = registros.get(c.id);
      return r ? [montarLinhaDeLeitura(c, r)] : [];
    });
  });

  private readonly consolidado = computed(() => this.store.diaConsolidado(this.data()));
  protected readonly habilidades = computed(() => this.consolidado().habilidades);
  protected readonly uso = computed(() => {
    const valor = this.consolidado().usoHabilidade;
    if (valor === null || valor === undefined) return 'Não respondido';
    return ESCALA_USO_HABILIDADE.find((e) => e.valor === valor)?.rotulo ?? String(valor);
  });
  protected readonly anotacao = computed(() => this.store.indice().diasPorData.get(this.data())?.anotacao ?? '');
  private readonly concluido = computed(() => this.store.indice().diasConcluidos.has(this.data()));

  /** Sem nada gravado (nem "Concluir"): só "Sem registro neste dia.". */
  protected readonly semRegistro = computed(
    () =>
      !this.concluido() &&
      !this.linhas().length &&
      !this.habilidades().length &&
      this.consolidado().usoHabilidade == null &&
      !this.anotacao(),
  );
}
