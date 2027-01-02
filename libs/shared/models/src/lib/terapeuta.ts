import * as z from 'zod';
import { IdSchema, InstanteSchema, VersionadoSchema } from './comum';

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

/** Quantos pacientes abertos recentemente o Início do modo guarda. */
export const RECENTES_MAX = 3;
export const ID_PERFIL_TERAPEUTA = 'perfil';
export const NOME_TERAPEUTA_MAX = 40;

const Base64Schema = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/);

/**
 * O que fica em aberto no banco do modo (`meta.cofre`): o suficiente para
 * derivar a chave do PIN e desembrulhar a chave de dados. Bytes em base64.
 */
export const MetaCofreSchema = z.object({
  versao: z.literal(1),
  kdf: z.object({
    alg: z.literal('PBKDF2-SHA256'),
    iteracoes: z.number().int().positive(),
    sal: Base64Schema,
  }),
  chaveEmbrulhada: z.object({ iv: Base64Schema, dados: Base64Schema }),
  criadoEm: InstanteSchema,
});
export type MetaCofre = z.infer<typeof MetaCofreSchema>;

export const PreferenciasModoSchema = z.object({
  ultimoModo: z.enum(['diario', 'terapeuta']),
});
export type PreferenciasModo = z.infer<typeof PreferenciasModoSchema>;

/**
 * Campos de todo documento do modo. Objetos "soltos": campos de uma versão
 * mais nova do app são mantidos ao regravar.
 */
export const DocumentoBaseSchema = z.looseObject({
  id: z.string().min(1),
  tipo: z.string().min(1),
  ...VersionadoSchema.shape,
});
export type DocumentoBase = z.infer<typeof DocumentoBaseSchema>;

export const PerfilTerapeutaSchema = z.looseObject({
  ...DocumentoBaseSchema.shape,
  id: z.literal(ID_PERFIL_TERAPEUTA),
  tipo: z.literal('perfil-terapeuta'),
  nome: z.string().trim().min(1).max(NOME_TERAPEUTA_MAX).optional(),
  ativadoEm: InstanteSchema,
  ultimaMudancaEm: InstanteSchema,
  ultimoBackupEm: InstanteSchema.optional(),
  recentes: z.array(IdSchema).max(RECENTES_MAX),
});
export type PerfilTerapeuta = z.infer<typeof PerfilTerapeutaSchema>;

/** Documentos que este app conhece. Os de outros tipos são guardados como estão. */
export const DocumentoTerapeutaSchema = z.discriminatedUnion('tipo', [PerfilTerapeutaSchema]);
export type DocumentoTerapeuta = z.infer<typeof DocumentoTerapeutaSchema>;
