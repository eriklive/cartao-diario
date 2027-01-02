import * as z from 'zod';
import {
  CHAVES_IMPULSO,
  ENTRADA_SESSAO_MAX,
  IDS_ENTRADAS_SESSAO,
  INTENSIDADE_MAX,
  PROGRESSO_MAX,
  PROGRESSO_MIN,
  USO_HABILIDADE_MAX,
} from './catalogos';
import { DataLocalSchema, HorarioSchema, IdSchema, InstanteSchema, VersionadoSchema } from './comum';

export const TipoComportamentoSchema = z.enum(['impulso', 'alvo']);
export type TipoComportamento = z.infer<typeof TipoComportamentoSchema>;

export const NomeComportamentoSchema = z.string().trim().min(1, 'Dê um nome').max(60, 'Use até 60 caracteres');

/** Um item da lista do dia: impulso fixo do cartão ou comportamento-alvo da pessoa. */
export const ComportamentoSchema = VersionadoSchema.extend({
  id: IdSchema,
  tipo: TipoComportamentoSchema,
  /** Só nos impulsos fixos. */
  chave: z.enum(CHAVES_IMPULSO).optional(),
  nome: NomeComportamentoSchema,
  ordem: z.int().min(0),
  /** Aparece no registro do dia a partir desta data. */
  ativoDesde: DataLocalSchema,
  /** Arquivado: sai do registro do dia, mas o histórico continua nas exportações. */
  arquivadoEm: DataLocalSchema.optional(),
  /** Oculto do registro do dia pela pessoa. Só vale para "Usar drogas" (chave `usar-drogas`). */
  ocultoEm: InstanteSchema.optional(),
});
export type Comportamento = z.infer<typeof ComportamentoSchema>;

export const HabilidadeIdSchema = z.string().regex(/^[a-z0-9-]+\.[a-z0-9-]+$/, 'Habilidade inválida');

/** H: uso de habilidades, 0 a 7. */
export const UsoHabilidadeSchema = z.int().min(0).max(USO_HABILIDADE_MAX);

/**
 * Resposta de um comportamento num dia (I · A).
 * A chave natural é `[data, comportamentoId]`: no máximo um por dia.
 * Item sem registro no dia conta como 0.
 */
export const RegistroSchema = VersionadoSchema.extend({
  data: DataLocalSchema,
  comportamentoId: IdSchema,
  /** I: intensidade do impulso, 0 a 5; `null` = marcado sem nota (sai em branco na exportação). */
  intensidade: z.int().min(0).max(INTENSIDADE_MAX).nullable(),
  /** A: agiu pelo impulso? `null` = "agiu?" sem resposta (sai em branco na exportação). */
  seguiu: z.boolean().nullable(),
  /**
   * **Legado** (só leitura): H por comportamento, do formato antigo.
   * Hoje H é do dia (`Dia.usoHabilidade`); o valor antigo nunca é apagado.
   */
  usoHabilidade: UsoHabilidadeSchema.optional(),
  /** **Legado** (só leitura): habilidades por comportamento, do formato antigo. Ver `Dia.habilidades`. */
  habilidades: z.array(HabilidadeIdSchema).optional(),
});
export type Registro = z.infer<typeof RegistroSchema>;

/**
 * Respostas de um comportamento, sem os campos de controle. H e habilidades
 * são do dia (`Dia`); os legados do registro nunca vêm da resposta.
 * `null` = sem resposta ainda (linha incompleta), nunca o mesmo que 0 ou "Não".
 */
export interface RespostaRegistro {
  intensidade: number | null;
  seguiu: boolean | null;
}

export const ANOTACAO_MAX = 4000;

/**
 * O dia: "Concluir", H e habilidades do dia e anotação.
 * O dia está no modelo novo quando `habilidades` está definido (mesmo vazio);
 * sem isso, H e habilidades vêm dos registros antigos (ver `consolidarDia`).
 */
export const DiaSchema = VersionadoSchema.extend({
  data: DataLocalSchema,
  /** Marca que o dia foi revisado ("Concluir"), mesmo sem nada marcado. */
  concluidoEm: InstanteSchema.optional(),
  /** H do dia, 0 a 7; `null` = sem resposta. */
  usoHabilidade: UsoHabilidadeSchema.nullable().optional(),
  /** Habilidades usadas no dia. Definido = dia no modelo novo. */
  habilidades: z.array(HabilidadeIdSchema).optional(),
  anotacao: z.string().max(ANOTACAO_MAX).optional(),
});
export type Dia = z.infer<typeof DiaSchema>;

export const EntradasSessaoSchema = z.partialRecord(
  z.enum(IDS_ENTRADAS_SESSAO),
  z.int().min(0).max(ENTRADA_SESSAO_MAX),
);
export type EntradasSessao = z.infer<typeof EntradasSessaoSchema>;

/** Fechamento de uma semana (segunda a domingo), preenchido antes da sessão. */
export const FechamentoSchema = VersionadoSchema.extend({
  /** Segunda-feira da semana. */
  semanaInicio: DataLocalSchema,
  tarefaCasa: z.string().max(2000),
  resultadoTarefa: z.string().max(2000),
  /** −3 a +3; `null` enquanto não respondido. */
  progresso: z.int().min(PROGRESSO_MIN).max(PROGRESSO_MAX).nullable(),
  entradasSessao: EntradasSessaoSchema,
  notasTerapeuta: z.string().max(4000),
  /** Preenchido ao tocar "Salvar semana": a semana passa a contar como fechada. */
  fechadaEm: InstanteSchema.optional(),
});
export type Fechamento = z.infer<typeof FechamentoSchema>;

export const LembreteSchema = z.object({
  ativo: z.boolean(),
  horario: HorarioSchema,
});
export type Lembrete = z.infer<typeof LembreteSchema>;

export const PerfilSchema = z.object({
  nome: z.string().trim().min(1, 'Diga como quer ser chamado(a)').max(40),
  lembrete: LembreteSchema,
  contatoTerapeuta: z.string().max(40).optional(),
  onboardingConcluidoEm: InstanteSchema.optional(),
  ultimoBackupEm: InstanteSchema.optional(),
  /** Aviso único de que os nomes das habilidades mudaram: `pendente` até a pessoa dispensar. */
  avisoNomesHabilidades: z.enum(['pendente', 'dispensado']).optional(),
  /** Identificador estável deste diário: vai em todo arquivo que o paciente manda e no backup. */
  diarioId: IdSchema.optional(),
  atualizadoEm: InstanteSchema,
});
export type Perfil = z.infer<typeof PerfilSchema>;
