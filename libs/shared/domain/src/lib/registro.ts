import { LIMIAR_APOIO, type Comportamento, type RespostaRegistro } from '@cartao/shared/models';

export const RESPOSTA_EM_BRANCO: Readonly<RespostaRegistro> = Object.freeze({
  intensidade: 0,
  seguiu: false,
});

/** Comportamento marcado, ainda sem nota nem "agiu?" (linha incompleta). */
export const RESPOSTA_MARCADA: Readonly<RespostaRegistro> = Object.freeze({
  intensidade: null,
  seguiu: null,
});

export function podeResponderSeguiu(r: Pick<RespostaRegistro, 'intensidade'>): boolean {
  return r.intensidade !== null && r.intensidade > 0;
}

/**
 * Aplica as regras antes de gravar: intensidade 0 força "agiu: Não" e
 * intensidade sem nota (`null`) força "agiu?" sem resposta. H e habilidades
 * não dependem do impulso (são do dia), e os campos legados de um registro
 * antigo passam sem mudança: nunca são apagados aqui.
 */
export function normalizarResposta<T extends RespostaRegistro>(r: T): T {
  if (r.intensidade === null) return r.seguiu === null ? r : { ...r, seguiu: null };
  if (r.intensidade > 0) return r;
  return r.seguiu === false ? r : { ...r, seguiu: false };
}

/** Estado de uma linha marcada: sem nota, com nota > 0 sem "agiu?", ou completa. */
export type EstadoDaLinha = 'sem-nota' | 'sem-acao' | 'completa';

export function estadoDaLinha(r: RespostaRegistro): EstadoDaLinha {
  if (r.intensidade === null) return 'sem-nota';
  if (r.intensidade > 0 && r.seguiu === null) return 'sem-acao';
  return 'completa';
}

/** Apoio em destaque: "Me matar" com intensidade alta. Sem nota nunca exige apoio. */
export function exigeApoio(r: Pick<RespostaRegistro, 'intensidade'>, c: Pick<Comportamento, 'chave'>): boolean {
  return c.chave === 'me-matar' && r.intensidade !== null && r.intensidade >= LIMIAR_APOIO;
}

/** Linha de resumo do comportamento no dia. H e habilidades são do dia e não entram aqui. */
export function resumirResposta(r: RespostaRegistro | undefined): string {
  if (!r) return 'Não registrado · conta como 0';
  if (r.intensidade === null) return 'Sem nota ainda';
  if (r.intensidade === 0) return 'Impulso 0';
  if (r.seguiu === null) return `Impulso ${r.intensidade}`;
  return `Impulso ${r.intensidade} · agiu: ${r.seguiu ? 'Sim' : 'Não'}`;
}
