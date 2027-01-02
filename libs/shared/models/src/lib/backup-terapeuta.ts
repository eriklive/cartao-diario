import * as z from 'zod';
import { InstanteSchema } from './comum';
import { DocumentoBaseSchema } from './documento';

export const BACKUP_TERAPEUTA_APP = 'cartao-diario-terapeuta';
export const BACKUP_TERAPEUTA_FORMATO = 1;

/**
 * O cabeçalho vem de um arquivo escolhido pela pessoa: dado não confiável.
 * O piso impede um arquivo que enfraqueça a derivação; o teto, um que trave o
 * aparelho por minutos.
 */
export const ITERACOES_MINIMAS_BACKUP = 100_000;
export const ITERACOES_MAXIMAS_BACKUP = 5_000_000;

const Base64Schema = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/);

/** `iteracoesMinimas` só muda nos testes, que usam poucas iterações. */
export function cabecalhoBackupTerapeutaSchema(iteracoesMinimas: number = ITERACOES_MINIMAS_BACKUP) {
  return z.object({
    app: z.literal(BACKUP_TERAPEUTA_APP),
    formato: z.literal(BACKUP_TERAPEUTA_FORMATO),
    kdf: z.object({
      alg: z.literal('PBKDF2-SHA256'),
      iteracoes: z.number().int().min(iteracoesMinimas).max(ITERACOES_MAXIMAS_BACKUP),
      /** 16 bytes. */
      sal: z.string().regex(/^[A-Za-z0-9+/]{22}==$/),
    }),
    cifra: z.object({
      alg: z.literal('AES-GCM'),
      /** 12 bytes. */
      iv: z.string().regex(/^[A-Za-z0-9+/]{16}$/),
    }),
    dados: Base64Schema,
  });
}

/** O que fica em aberto no arquivo `.backup`: só o necessário para decifrar. */
export const CabecalhoBackupTerapeutaSchema = cabecalhoBackupTerapeutaSchema();
export type CabecalhoBackupTerapeuta = z.infer<typeof CabecalhoBackupTerapeutaSchema>;

/** O que vai cifrado. Documentos de tipo desconhecido são mantidos como estão. */
export const ConteudoBackupTerapeutaSchema = z.object({
  exportadoEm: InstanteSchema,
  documentos: z.array(DocumentoBaseSchema),
});
export type ConteudoBackupTerapeuta = z.infer<typeof ConteudoBackupTerapeutaSchema>;
