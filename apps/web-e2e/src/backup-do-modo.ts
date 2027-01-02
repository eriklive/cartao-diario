import { gerarBackupCifrado } from '@cartao/shared/domain';

export const SENHA_BACKUP = 'uma frase bem comprida';

type Documento = Parameters<typeof gerarBackupCifrado>[0][number];

export function perfil(em: Date, extras: Record<string, unknown> = {}): Documento {
  const t = em.toISOString();
  return {
    id: 'perfil',
    tipo: 'perfil-terapeuta',
    ativadoEm: t,
    ultimaMudancaEm: t,
    recentes: [],
    criadoEm: t,
    atualizadoEm: t,
    ...extras,
  };
}

export function paciente(id: string, nome: string, extras: Record<string, unknown> = {}): Documento {
  const t = '2026-10-01T12:00:00.000Z';
  return { id, tipo: 'paciente', nome, contatos: [], diarioIds: [], criadoEm: t, atualizadoEm: t, ...extras };
}

/** Os ids dos pacientes precisam ser UUIDs: um por número, sempre igual. */
export const idDe = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Arquivo `.backup` como o app gera, para preparar um aparelho com dados. */
export async function arquivoDeBackup(documentos: Documento[], exportadoEm: Date) {
  const texto = await gerarBackupCifrado(documentos, SENHA_BACKUP, exportadoEm);
  return { name: 'cartao-diario-terapeuta.backup', mimeType: 'application/octet-stream', buffer: Buffer.from(texto) };
}
