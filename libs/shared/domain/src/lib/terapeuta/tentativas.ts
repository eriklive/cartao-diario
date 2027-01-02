import type { Tentativas } from '@cartao/shared/models';

/** Erros seguidos permitidos sem pausa; o 5º já inicia a primeira (RN17). */
export const ERROS_ANTES_DA_PAUSA = 4;

/** Pausa depois do 5º, 6º, 7º e do 8º erro em diante (RN18). Nada é apagado. */
export const PAUSAS_MS: readonly number[] = [30_000, 60_000, 300_000, 900_000];

export interface EstadoTentativas {
  emPausa: boolean;
  restanteMs: number;
  /** Quantos erros ainda cabem antes da próxima pausa (o próximo erro conta). */
  faltamAntesDaPausa: number;
}

export function pausaDoErro(erros: number): number {
  if (erros <= ERROS_ANTES_DA_PAUSA) return 0;
  return PAUSAS_MS[Math.min(erros - ERROS_ANTES_DA_PAUSA, PAUSAS_MS.length) - 1];
}

export function semTentativas(): Tentativas {
  return { erros: 0 };
}

export function registrarErro(t: Tentativas, agora: Date): Tentativas {
  const erros = t.erros + 1;
  const pausaMs = pausaDoErro(erros);
  if (pausaMs === 0) return { erros };
  return { erros, pausaMs, pausaAte: new Date(agora.getTime() + pausaMs).toISOString() };
}

export function registrarAcerto(): Tentativas {
  return semTentativas();
}

/**
 * Tempo que falta da pausa. O relógio do aparelho pode ser mexido: o restante
 * nunca passa de `pausaMs` contado a partir de agora (relógio voltou → limita)
 * e acaba se o relógio avançou além do fim.
 */
export function estadoTentativas(t: Tentativas, agora: Date): EstadoTentativas {
  const faltamAntesDaPausa = Math.max(1, ERROS_ANTES_DA_PAUSA + 1 - t.erros);
  if (!t.pausaAte) return { emPausa: false, restanteMs: 0, faltamAntesDaPausa };
  const limite = t.pausaMs ?? pausaDoErro(t.erros);
  const fim = Date.parse(t.pausaAte);
  const bruto = Number.isNaN(fim) ? limite : fim - agora.getTime();
  const restanteMs = Math.max(0, Math.min(bruto, limite));
  return { emPausa: restanteMs > 0, restanteMs, faltamAntesDaPausa };
}

/**
 * Se o relógio voltou e o fim gravado ficou mais longe que a pausa inteira,
 * devolve as tentativas com o fim reancorado em `agora + restante` (para
 * gravar e a pausa não durar o tempo que o relógio voltou). Senão, devolve `t`.
 */
export function normalizarTentativas(t: Tentativas, agora: Date): Tentativas {
  if (!t.pausaAte) return t;
  const { restanteMs } = estadoTentativas(t, agora);
  const fim = Date.parse(t.pausaAte);
  if (!Number.isNaN(fim) && fim - agora.getTime() <= restanteMs) return t;
  return { ...t, pausaAte: new Date(agora.getTime() + restanteMs).toISOString() };
}

/** "PIN incorreto. Mais 3 tentativas antes de uma pausa de 30 segundos." */
export function textoPinIncorreto(faltam: number): string {
  const tentativas = faltam === 1 ? '1 tentativa' : `${faltam} tentativas`;
  return `PIN incorreto. Mais ${tentativas} antes de uma pausa de 30 segundos.`;
}

/** Relógio da pausa: "0:28" abaixo de 1 minuto; "4 min 50 s" (ou "5 min") a partir dele. */
export function textoPausa(restanteMs: number): string {
  const total = Math.max(0, Math.ceil(restanteMs / 1000));
  const min = Math.floor(total / 60);
  const s = total % 60;
  if (min === 0) return `0:${String(s).padStart(2, '0')}`;
  return s === 0 ? `${min} min` : `${min} min ${s} s`;
}
