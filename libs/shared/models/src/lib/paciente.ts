import * as z from 'zod';
import { DataLocalSchema, IdSchema } from './comum';
import { DocumentoBaseSchema } from './documento';

export const NOME_PACIENTE_MAX = 60;
export const OBSERVACAO_PACIENTE_MAX = 280;
export const CONTATOS_MAX = 3;
export const NOME_CONTATO_MAX = 60;
export const RELACAO_CONTATO_MAX = 40;

/** Microcopy dos erros do cadastro (UX da #54, seção 8). */
export const MENSAGENS_PACIENTE = {
  semNome: 'Escreva um nome ou apelido.',
  tamanhoNome: `Use de 1 a ${NOME_PACIENTE_MAX} caracteres.`,
  nomeDuplicado:
    'Já existe um paciente com esse nome. Se quiser diferenciar, use um apelido ou a inicial do sobrenome.',
  inicioFuturo: 'A data de início não pode ser depois de hoje.',
  telefone: 'Confira o telefone: use de 8 a 15 números (pode ter +, espaço, parênteses e hífen).',
  limiteContatos: `Limite de ${CONTATOS_MAX} contatos por paciente.`,
  nomeNaoConfere: (nome: string) => `O nome não confere. Digite ${nome}, como está na ficha.`,
} as const;

/** Só dígitos, "+", espaço, parênteses e hífen, com 8 a 15 dígitos. */
export function telefoneValido(telefone: string): boolean {
  if (!/^[\d+ ()-]+$/.test(telefone)) return false;
  const digitos = telefone.replace(/\D/g, '').length;
  return digitos >= 8 && digitos <= 15;
}

export const ContatoEmergenciaSchema = z.looseObject({
  id: IdSchema,
  nome: z.string().trim().max(NOME_CONTATO_MAX).optional(),
  relacao: z.string().trim().max(RELACAO_CONTATO_MAX).optional(),
  telefone: z.string().trim().refine(telefoneValido, MENSAGENS_PACIENTE.telefone),
});
export type ContatoEmergencia = z.infer<typeof ContatoEmergenciaSchema>;

/** Ficha curta do paciente: só o necessário (RN17), sempre cifrada no banco do modo. */
export const PacienteSchema = z.looseObject({
  ...DocumentoBaseSchema.shape,
  id: IdSchema,
  tipo: z.literal('paciente'),
  nome: z.string().trim().min(1, MENSAGENS_PACIENTE.semNome).max(NOME_PACIENTE_MAX, MENSAGENS_PACIENTE.tamanhoNome),
  inicioEm: DataLocalSchema.optional(),
  observacao: z.string().max(OBSERVACAO_PACIENTE_MAX).optional(),
  contatos: z.array(ContatoEmergenciaSchema).max(CONTATOS_MAX, MENSAGENS_PACIENTE.limiteContatos),
  encerradoEm: DataLocalSchema.optional(),
  /** Diários vinculados a este paciente (preenchido pela importação, #55). */
  diarioIds: z.array(IdSchema).default([]),
});
export type Paciente = z.infer<typeof PacienteSchema>;
