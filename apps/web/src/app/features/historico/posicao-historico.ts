import { Injectable } from '@angular/core';
import { TAMANHO_LOTE_HISTORICO, type GrupoDoHistorico } from '@cartao/shared/domain';

/** Id do `h2` do grupo (alvo do foco ao carregar mais e ao voltar para um bloco de semanas vazias). */
export const idGrupo = (g: GrupoDoHistorico) => `${g.tipo === 'semana' ? 'semana' : 'vazias'}-${g.inicio}`;

/** Id do link da linha do dia (alvo do foco ao voltar da página do dia). */
export const idDiaNoHistorico = (data: string) => `dia-${data}`;

/** Id da linha de uma sequência recolhida (alvo do foco quando o dia aberto está nela). */
export const idSequencia = (inicio: string) => `sequencia-${inicio}`;

export interface AlvoNoHistorico {
  /** Posição do grupo na lista completa. */
  grupo: number;
  /** Id do elemento que recebe o foco. */
  id: string;
}

/**
 * Onde o dia está na lista: a linha dele, a sequência recolhida que o contém ou,
 * dentro de um bloco de semanas vazias, o título do bloco. `null` se não está na lista.
 */
export function alvoNoHistorico(grupos: readonly GrupoDoHistorico[], data: string): AlvoNoHistorico | null {
  for (const [i, g] of grupos.entries()) {
    if (data < g.inicio || data > g.fim) continue;
    if (g.tipo === 'semanas-vazias') return { grupo: i, id: idGrupo(g) };
    for (const item of g.itens) {
      if (item.tipo === 'dia' && item.resumo.data === data) return { grupo: i, id: idDiaNoHistorico(data) };
      if (item.tipo === 'sequencia' && data >= item.inicio && data <= item.fim) {
        return { grupo: i, id: idSequencia(item.inicio) };
      }
    }
    return null;
  }
  return null;
}

/** Lotes que precisam estar abertos para o grupo `indice` aparecer. */
export function lotesParaGrupo(indice: number, tamanhoLote = TAMANHO_LOTE_HISTORICO): number {
  return Math.floor(Math.max(0, indice) / tamanhoLote) + 1;
}

/**
 * Ponto da lista do Histórico para voltar a ele depois de abrir um dia (#17).
 * Só em memória: fechar o app volta para Hoje, e nada disso é gravado.
 */
@Injectable({ providedIn: 'root' })
export class PosicaoHistorico {
  private _lotes = 1;
  private _diaEmFoco: string | null = null;

  /** Lotes abertos na última visita ao Histórico (reabertos só na volta da página do dia). */
  get lotes(): number {
    return this._lotes;
  }

  /** Último dia aberto pelo Histórico, até o Histórico usar. */
  get diaEmFoco(): string | null {
    return this._diaEmFoco;
  }

  lembrarLotes(lotes: number): void {
    this._lotes = Math.max(1, Math.floor(lotes));
  }

  lembrarDia(data: string): void {
    this._diaEmFoco = data;
  }

  /** Devolve o dia em foco e limpa: a posição vale para uma volta só. */
  usarDiaEmFoco(): string | null {
    const data = this._diaEmFoco;
    this._diaEmFoco = null;
    return data;
  }

  /** Lotes a abrir: os que estavam abertos ou os necessários para conter o dia. */
  lotesPara(grupos: readonly GrupoDoHistorico[], data: string | null): number {
    const alvo = data ? alvoNoHistorico(grupos, data) : null;
    return Math.max(this._lotes, alvo ? lotesParaGrupo(alvo.grupo) : 1);
  }
}
