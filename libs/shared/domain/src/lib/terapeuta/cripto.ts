/**
 * Cifragem do modo terapeuta, só com Web Crypto (`globalThis.crypto.subtle`),
 * que existe no navegador (HTTPS) e no Node.
 *
 * Esquema (RN6 a RN8):
 * - Os dados são cifrados com uma **chave de dados** aleatória (AES-GCM 256).
 * - A chave de dados é guardada **embrulhada** (`wrapKey('raw')`) por uma
 *   chave derivada do PIN: PBKDF2-HMAC-SHA256, sal de 16 bytes,
 *   `ITERACOES_PBKDF2` iterações. Sal e iterações são gravados junto, para o
 *   número de iterações poder subir no futuro.
 * - Não existe hash do PIN: conferir o PIN é conseguir desembrulhar a chave
 *   (o AES-GCM acusa a chave errada, e isso vira `PinIncorreto`).
 * - Na memória, a chave de dados fica **não extraível**. Trocar o PIN
 *   desembrulha como extraível só durante a troca e reembrulha com a chave do
 *   PIN novo; os documentos não são recifrados.
 * - Cada documento é JSON cifrado com IV aleatório próprio e AAD obrigatório
 *   (o cofre usa `cd-terapeuta/v1/<id>`), o que impede trocar cifrados de lugar.
 * - O backup cifrado usa a mesma derivação com a senha do backup e sal próprio.
 */

export const ITERACOES_PBKDF2 = 600_000;
export const TAMANHO_SAL = 16;
export const TAMANHO_IV = 12;

const ALG = { name: 'AES-GCM', length: 256 } as const;

/** O PIN (ou a senha) não abre a chave embrulhada. */
export class PinIncorreto extends Error {
  constructor() {
    super('PIN incorreto');
    this.name = 'PinIncorreto';
  }
}

/** O cifrado não confere com a chave ou com o AAD (corrompido ou trocado de lugar). */
export class FalhaAoDecifrar extends Error {
  constructor() {
    super('Não foi possível decifrar');
    this.name = 'FalhaAoDecifrar';
  }
}

export interface Cifrado {
  iv: Uint8Array<ArrayBuffer>;
  dados: ArrayBuffer;
}

function subtle(): SubtleCrypto {
  return globalThis.crypto.subtle;
}

function aleatorio(tamanho: number): Uint8Array<ArrayBuffer> {
  return globalThis.crypto.getRandomValues(new Uint8Array(tamanho));
}

function texto(valor: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(valor);
}

/** AAD vazio deixaria um cifrado ir para qualquer lugar: é erro de programação. */
function aadObrigatorio(aad: string): Uint8Array<ArrayBuffer> {
  if (!aad) throw new TypeError('AAD obrigatório');
  return texto(aad);
}

function ehFalhaDeOperacao(erro: unknown): boolean {
  return typeof erro === 'object' && erro !== null && (erro as { name?: unknown }).name === 'OperationError';
}

export function gerarSal(): Uint8Array<ArrayBuffer> {
  return aleatorio(TAMANHO_SAL);
}

/**
 * Chave AES-GCM 256 **não extraível** derivada do segredo (PIN ou senha do
 * backup) por PBKDF2-HMAC-SHA256. Por padrão só embrulha a chave de dados; o
 * backup pede `usos` de cifrar. O segredo é normalizado (NFC) para a mesma
 * senha com acentos abrir em qualquer aparelho.
 */
export async function derivarChave(
  segredo: string,
  sal: Uint8Array<ArrayBuffer>,
  iteracoes: number = ITERACOES_PBKDF2,
  usos: KeyUsage[] = ['wrapKey', 'unwrapKey'],
): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', texto(segredo.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteracoes },
    base,
    ALG,
    false,
    usos,
  );
}

/** Chave de dados nova. Extraível só para poder ser embrulhada. */
export function gerarChaveDados(): Promise<CryptoKey> {
  return subtle().generateKey(ALG, true, ['encrypt', 'decrypt']) as Promise<CryptoKey>;
}

export async function embrulharChave(chave: CryptoKey, kek: CryptoKey): Promise<Cifrado> {
  const iv = aleatorio(TAMANHO_IV);
  const dados = await subtle().wrapKey('raw', chave, kek, { name: 'AES-GCM', iv });
  return { iv, dados };
}

/** Desembrulha a chave de dados; chave do PIN errada vira `PinIncorreto`. */
export async function desembrulharChave(embrulhada: Cifrado, kek: CryptoKey, extraivel = false): Promise<CryptoKey> {
  try {
    return await subtle().unwrapKey(
      'raw',
      embrulhada.dados,
      kek,
      { name: 'AES-GCM', iv: embrulhada.iv },
      ALG,
      extraivel,
      ['encrypt', 'decrypt'],
    );
  } catch (erro) {
    if (ehFalhaDeOperacao(erro)) throw new PinIncorreto();
    throw erro;
  }
}

export async function cifrarJson(chave: CryptoKey, valor: unknown, aad: string): Promise<Cifrado> {
  const additionalData = aadObrigatorio(aad);
  const iv = aleatorio(TAMANHO_IV);
  const dados = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData }, chave, texto(JSON.stringify(valor)));
  return { iv, dados };
}

/** Valida só a cifra; quem chama valida o formato (Zod). */
export async function decifrarJson(chave: CryptoKey, cifrado: Cifrado, aad: string): Promise<unknown> {
  const additionalData = aadObrigatorio(aad);
  let claro: ArrayBuffer;
  try {
    claro = await subtle().decrypt({ name: 'AES-GCM', iv: cifrado.iv, additionalData }, chave, cifrado.dados);
  } catch (erro) {
    if (ehFalhaDeOperacao(erro)) throw new FalhaAoDecifrar();
    throw erro;
  }
  return JSON.parse(new TextDecoder().decode(claro));
}

export function paraBase64(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binario = '';
  const PEDACO = 0x8000;
  for (let i = 0; i < u8.length; i += PEDACO) {
    binario += String.fromCharCode(...u8.subarray(i, i + PEDACO));
  }
  return btoa(binario);
}

/** Lança se o texto não for base64 válido. */
export function deBase64(base64: string): Uint8Array<ArrayBuffer> {
  const binario = atob(base64);
  const u8 = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) u8[i] = binario.charCodeAt(i);
  return u8;
}
