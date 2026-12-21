import * as z from 'zod';
import { InstanteSchema } from './comum';

/** Tamanho do PIN do modo terapeuta, em números (RN2). */
export const PIN_MIN = 6;
export const PIN_MAX = 12;

/**
 * Erros seguidos de PIN e a pausa em curso (RN17, RN18). Fica em aberto no
 * banco do modo (`meta.tentativas`) para sobreviver a recarregar e fechar o
 * app; não tem dado de paciente.
 */
export const TentativasSchema = z.object({
  erros: z.number().int().min(0),
  /** Fim da pausa pelo relógio do aparelho. */
  pausaAte: InstanteSchema.optional(),
  /** Duração da pausa em curso: limita a espera se o relógio voltar. */
  pausaMs: z.number().int().min(0).optional(),
});
export type Tentativas = z.infer<typeof TentativasSchema>;

/** Opções de "Ao sair do app": imediatamente, 1 min, 5 min (RN12). */
export const OPCOES_BLOQUEIO_AO_SAIR_MS = [0, 60_000, 300_000] as const;
/** Opções de "Sem uso, com o app aberto": 2 min, 5 min (RN13). Não existe "nunca". */
export const OPCOES_BLOQUEIO_SEM_USO_MS = [120_000, 300_000] as const;

export const ConfigBloqueioSchema = z.object({
  aoSairMs: z.union([z.literal(0), z.literal(60_000), z.literal(300_000)]).default(60_000),
  semUsoMs: z.union([z.literal(120_000), z.literal(300_000)]).default(300_000),
});
export type ConfigBloqueio = z.infer<typeof ConfigBloqueioSchema>;

/** O aviso de inatividade aparece este tempo antes de bloquear. */
export const AVISO_INATIVIDADE_MS = 30_000;
