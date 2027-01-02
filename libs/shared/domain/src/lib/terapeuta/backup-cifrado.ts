import {
  BACKUP_APP,
  BACKUP_TERAPEUTA_APP,
  BACKUP_TERAPEUTA_FORMATO,
  ConteudoBackupTerapeutaSchema,
  ITERACOES_MINIMAS_BACKUP,
  cabecalhoBackupTerapeutaSchema,
  type CabecalhoBackupTerapeuta,
  type ConteudoBackupTerapeuta,
  type DataLocal,
  type DocumentoBase,
} from '@cartao/shared/models';
import { diferencaEmDias, paraDataLocal } from '../datas';
import { ITERACOES_PBKDF2, cifrarJson, deBase64, decifrarJson, derivarChave, gerarSal, paraBase64 } from './cripto';

export const SENHA_BACKUP_MIN = 12;

/** Dias sem backup, com mudanças, até o lembrete do modo aparecer (RN32). */
export const DIAS_PARA_LEMBRAR_BACKUP_TERAPEUTA = 7;

interface MarcasDoBackup {
  ativadoEm: string;
  ultimaMudancaEm: string;
  ultimoBackupEm?: string;
}

const diaDe = (instante: string) => paraDataLocal(new Date(instante));

/**
 * Texto do lembrete, ou `null`: 7 dias desde o último backup (ou desde a
 * ativação) **e** alguma mudança depois dele.
 */
export function backupTerapeutaPendente(
  { ativadoEm, ultimaMudancaEm, ultimoBackupEm }: MarcasDoBackup,
  hoje: DataLocal,
): string | null {
  const desde = ultimoBackupEm ?? ativadoEm;
  if (Date.parse(ultimaMudancaEm) <= Date.parse(desde)) return null;
  const dias = diferencaEmDias(diaDe(desde), hoje);
  if (dias < DIAS_PARA_LEMBRAR_BACKUP_TERAPEUTA) return null;
  return ultimoBackupEm
    ? `Você tem mudanças desde o último backup, há ${dias} dias. Faça um backup para não perder registros.`
    : 'Você ainda não fez backup cifrado. Faça um para não perder registros.';
}

export const TEXTO_BACKUP_NAO_ABRIU = 'Senha incorreta ou arquivo danificado. Nada foi alterado.';
export const TEXTO_BACKUP_VERSAO_NOVA =
  'Este backup foi feito por uma versão mais nova do app. Atualize o app e tente de novo.';
export const TEXTO_NAO_E_BACKUP_TERAPEUTA =
  'Este arquivo não é um backup do modo terapeuta ou está danificado. Nada foi alterado.';

/** Amarra o cifrado ao app e ao formato. */
const AAD = `${BACKUP_TERAPEUTA_APP}/v${BACKUP_TERAPEUTA_FORMATO}`;
const USOS: KeyUsage[] = ['encrypt', 'decrypt'];

export type ErroSenhaBackup = { faltam: number } | 'diferentes' | null;

/** Conta caracteres, não unidades UTF-16: um emoji vale um. */
export function validarSenhaBackup(senha: string, repeticao: string): ErroSenhaBackup {
  const tamanho = [...senha.normalize('NFC')].length;
  if (tamanho < SENHA_BACKUP_MIN) return { faltam: SENHA_BACKUP_MIN - tamanho };
  return senha.normalize('NFC') === repeticao.normalize('NFC') ? null : 'diferentes';
}

/**
 * O PIN tem no máximo 12 números e a senha no mínimo 12 caracteres: só uma
 * senha de exatamente 12 dígitos pode ser o PIN. Quem chama testa no cofre.
 */
export function senhaPodeSerPin(senha: string): boolean {
  return /^\d{12}$/.test(senha);
}

export function nomeArquivoBackupTerapeuta(data: string): string {
  return `cartao-diario-terapeuta-${data}.backup`;
}

/** Texto do arquivo `.backup`: cabeçalho aberto e documentos cifrados com a senha. */
export async function gerarBackupCifrado(
  documentos: readonly DocumentoBase[],
  senha: string,
  agora: Date,
  iteracoes: number = ITERACOES_PBKDF2,
): Promise<string> {
  const sal = gerarSal();
  const chave = await derivarChave(senha, sal, iteracoes, USOS);
  const conteudo: ConteudoBackupTerapeuta = { exportadoEm: agora.toISOString(), documentos: [...documentos] };
  const cifrado = await cifrarJson(chave, conteudo, AAD);
  const arquivo: CabecalhoBackupTerapeuta = {
    app: BACKUP_TERAPEUTA_APP,
    formato: BACKUP_TERAPEUTA_FORMATO,
    kdf: { alg: 'PBKDF2-SHA256', iteracoes, sal: paraBase64(sal) },
    cifra: { alg: 'AES-GCM', iv: paraBase64(cifrado.iv) },
    dados: paraBase64(cifrado.dados),
  };
  return JSON.stringify(arquivo);
}

export type TipoArquivo = 'backup-terapeuta' | 'backup-diario' | 'versao-nova' | 'desconhecido';

interface Identificado {
  tipo: TipoArquivo;
  cabecalho?: CabecalhoBackupTerapeuta;
}

function identificar(texto: string, iteracoesMinimas: number): Identificado {
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto);
  } catch {
    return { tipo: 'desconhecido' };
  }
  if (!bruto || typeof bruto !== 'object') return { tipo: 'desconhecido' };
  const { app, formato } = bruto as { app?: unknown; formato?: unknown };
  if (app === BACKUP_APP) return { tipo: 'backup-diario' };
  if (app !== BACKUP_TERAPEUTA_APP) return { tipo: 'desconhecido' };
  if (typeof formato === 'number' && formato > BACKUP_TERAPEUTA_FORMATO) return { tipo: 'versao-nova' };
  const lido = cabecalhoBackupTerapeutaSchema(iteracoesMinimas).safeParse(bruto);
  return lido.success ? { tipo: 'backup-terapeuta', cabecalho: lido.data } : { tipo: 'desconhecido' };
}

/** Diz o que é o arquivo, só pelo que está em aberto (sem senha). */
export function identificarArquivo(texto: string, iteracoesMinimas: number = ITERACOES_MINIMAS_BACKUP): TipoArquivo {
  return identificar(texto, iteracoesMinimas).tipo;
}

export type AberturaBackup =
  | { ok: true; conteudo: ConteudoBackupTerapeuta; resumo: { exportadoEm: string; pacientes: number } }
  | { ok: false; erro: string };

/** Nunca lança. Senha errada e arquivo alterado dão o mesmo erro. */
export async function abrirBackupCifrado(
  texto: string,
  senha: string,
  iteracoesMinimas: number = ITERACOES_MINIMAS_BACKUP,
): Promise<AberturaBackup> {
  const { tipo, cabecalho } = identificar(texto, iteracoesMinimas);
  if (tipo === 'versao-nova') return { ok: false, erro: TEXTO_BACKUP_VERSAO_NOVA };
  if (!cabecalho) return { ok: false, erro: TEXTO_NAO_E_BACKUP_TERAPEUTA };
  let claro: unknown;
  try {
    const chave = await derivarChave(senha, deBase64(cabecalho.kdf.sal), cabecalho.kdf.iteracoes, USOS);
    claro = await decifrarJson(
      chave,
      { iv: deBase64(cabecalho.cifra.iv), dados: deBase64(cabecalho.dados).buffer },
      AAD,
    );
  } catch {
    return { ok: false, erro: TEXTO_BACKUP_NAO_ABRIU };
  }
  const lido = ConteudoBackupTerapeutaSchema.safeParse(claro);
  if (!lido.success) return { ok: false, erro: TEXTO_BACKUP_NAO_ABRIU };
  const pacientes = lido.data.documentos.filter((d) => d.tipo === 'paciente' && !d.removidoEm).length;
  return { ok: true, conteudo: lido.data, resumo: { exportadoEm: lido.data.exportadoEm, pacientes } };
}
