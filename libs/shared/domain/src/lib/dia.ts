import { MODULOS_HABILIDADES, canonizarHabilidades, type Dia, type Registro } from '@cartao/shared/models';

/** H e habilidades do dia, do jeito que as telas e a exportação mostram (RN14 da #15). */
export interface DiaConsolidado {
  /** H do dia, 0 a 7; `null` = sem resposta. */
  usoHabilidade: number | null;
  /** Ids canônicos, sem repetição. */
  habilidades: string[];
  /** Veio dos registros por comportamento (dia ainda não gravado no modelo novo). */
  formatoAntigo: boolean;
}

const ORDEM_DO_CATALOGO = new Map(
  MODULOS_HABILIDADES.flatMap((m) => m.habilidades.map((h) => h.id)).map((id, i) => [id, i] as const),
);

/** Ordem do catálogo; ids desconhecidos vão para o fim, na ordem em que apareceram. */
export function naOrdemDoCatalogo(ids: readonly string[]): string[] {
  const fora = ORDEM_DO_CATALOGO.size;
  return ids
    .map((id, i) => ({ id, i, pos: ORDEM_DO_CATALOGO.get(id) ?? fora }))
    .sort((a, b) => a.pos - b.pos || a.i - b.i)
    .map((x) => x.id);
}

/** O dia está no modelo novo quando `habilidades` está definido no registro `Dia` (mesmo vazio). */
export function ehDiaNoModeloNovo(dia: Dia | undefined): dia is Dia & { habilidades: string[] } {
  return !!dia && !dia.removidoEm && dia.habilidades !== undefined;
}

/**
 * H e habilidades de um dia. No modelo novo, valem os do `Dia`. Num dia antigo,
 * são derivados dos registros na leitura (nada é convertido no banco):
 * habilidades = união canônica, na ordem do catálogo; H = maior H entre os
 * registros com impulso > 0 (com impulso 0 o app antigo nem perguntava H).
 * Lápides são ignoradas.
 */
export function consolidarDia(dia: Dia | undefined, registrosDoDia: readonly Registro[]): DiaConsolidado {
  if (ehDiaNoModeloNovo(dia)) {
    return {
      usoHabilidade: dia.usoHabilidade ?? null,
      habilidades: canonizarHabilidades(dia.habilidades),
      formatoAntigo: false,
    };
  }
  const vivos = registrosDoDia.filter((r) => !r.removidoEm);
  const habilidades = naOrdemDoCatalogo(canonizarHabilidades(vivos.flatMap((r) => r.habilidades ?? [])));
  const usos = vivos.flatMap((r) =>
    (r.intensidade ?? 0) > 0 && r.usoHabilidade !== undefined ? [r.usoHabilidade] : [],
  );
  const usoHabilidade = usos.length ? Math.max(...usos) : null;
  return { usoHabilidade, habilidades, formatoAntigo: usoHabilidade !== null || habilidades.length > 0 };
}
