import { AVISO_INATIVIDADE_MS, type ConfigBloqueio } from '@cartao/shared/models';

/** Marca de tempo dupla: `Date.now()` e `performance.now()`, lidas pela plataforma. */
export interface MarcaDeTempo {
  relogio: number;
  monotonico: number;
}

/**
 * Tempo fora do app. Usa o maior entre o relógio do aparelho e o monotônico:
 * mexer no relógio nunca encurta o tempo fora, e o monotônico parado com a
 * tela apagada também não. Nunca negativo.
 */
export function tempoFora(saida: MarcaDeTempo, volta: MarcaDeTempo): number {
  return Math.max(0, volta.relogio - saida.relogio, volta.monotonico - saida.monotonico);
}

/** "Ao sair: imediatamente" (0) sempre bloqueia; senão, bloqueia ao atingir o tempo. */
export function deveBloquearAoVoltar(foraMs: number, config: ConfigBloqueio): boolean {
  return config.aoSairMs === 0 || foraMs >= config.aoSairMs;
}

/** Depois de quanto tempo sem uso aparece "O modo vai bloquear em 30 s". */
export function momentoDoAviso(config: ConfigBloqueio): number {
  return config.semUsoMs - AVISO_INATIVIDADE_MS;
}
