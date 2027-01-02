import * as z from 'zod';
import { VersionadoSchema } from './comum';

/**
 * Campos de todo documento do modo terapeuta. Objetos "soltos": campos de uma
 * versão mais nova do app são mantidos ao regravar.
 */
export const DocumentoBaseSchema = z.looseObject({
  id: z.string().min(1),
  tipo: z.string().min(1),
  ...VersionadoSchema.shape,
});
export type DocumentoBase = z.infer<typeof DocumentoBaseSchema>;
