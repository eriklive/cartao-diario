import { ESCALA_USO_HABILIDADE, LIMIAR_APOIO, type Comportamento, type RespostaRegistro } from '@cartao/shared/models';

export const RESPOSTA_EM_BRANCO: Readonly<RespostaRegistro> = Object.freeze({
  intensidade: 0,
  seguiu: false,
});

export function podeResponderSeguiu(r: Pick<RespostaRegistro, 'intensidade'>): boolean {
  return r.intensidade > 0;
}

/**
 * Aplica as regras do formulário antes de gravar: intensidade 0 zera "seguiu".
 * H e habilidades não dependem mais do impulso (são do dia), e os campos
 * legados de um registro antigo passam sem mudança: nunca são apagados aqui.
 */
export function normalizarResposta<T extends RespostaRegistro>(r: T): T {
  if (r.intensidade > 0) return r;
  return { ...r, intensidade: 0, seguiu: false };
}

/** Apoio em destaque: "Me matar" com intensidade alta. */
export function exigeApoio(r: Pick<RespostaRegistro, 'intensidade'>, c: Pick<Comportamento, 'chave'>): boolean {
  return c.chave === 'me-matar' && r.intensidade >= LIMIAR_APOIO;
}

export function rotuloUsoHabilidade(valor: number): string {
  return ESCALA_USO_HABILIDADE[valor]?.rotulo ?? String(valor);
}

/** Linha de resumo da lista do dia. */
export function resumirResposta(r: RespostaRegistro | undefined): string {
  if (!r) return 'Não registrado · conta como 0';
  if (r.intensidade === 0) return 'Impulso 0 · sem impulso';
  const n = r.habilidades?.length ?? 0;
  const partes = [`Impulso ${r.intensidade}`, r.seguiu ? 'seguiu' : 'não seguiu'];
  if (n) partes.push(`${n} ${n === 1 ? 'habilidade' : 'habilidades'}`);
  else if (r.usoHabilidade !== undefined) partes.push(rotuloUsoHabilidade(r.usoHabilidade));
  return partes.join(' · ');
}
