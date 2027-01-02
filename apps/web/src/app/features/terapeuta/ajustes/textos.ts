import type { ConfigBloqueio } from '@cartao/shared/models';

type AoSair = ConfigBloqueio['aoSairMs'];
type SemUso = ConfigBloqueio['semUsoMs'];

export const OPCOES_AO_SAIR: readonly { valor: AoSair; rotulo: string }[] = [
  { valor: 0, rotulo: 'Imediatamente' },
  { valor: 60_000, rotulo: 'Depois de 1 minuto' },
  { valor: 300_000, rotulo: 'Depois de 5 minutos' },
];

export const OPCOES_SEM_USO: readonly { valor: SemUso; rotulo: string }[] = [
  { valor: 120_000, rotulo: 'Depois de 2 minutos' },
  { valor: 300_000, rotulo: 'Depois de 5 minutos' },
];

/** "Ao sair: 1 min · Sem uso: 5 min" */
export function resumoBloqueio({ aoSairMs, semUsoMs }: ConfigBloqueio): string {
  const aoSair = aoSairMs === 0 ? 'imediatamente' : `${aoSairMs / 60_000} min`;
  return `Ao sair: ${aoSair} · Sem uso: ${semUsoMs / 60_000} min`;
}
