import { PIN_MAX, PIN_MIN } from '@cartao/shared/models';

export type ErroPin = 'curto' | 'longo' | 'nao-numerico' | 'obvio';

export const TEXTO_PIN_OBVIO = 'Esse PIN é fácil de adivinhar (números repetidos ou em sequência). Escolha outro.';
export const TEXTO_PIN_MAXIMO = 'Máximo de 12 números.';

/**
 * PINs comuns que não caem nas regras de repetição e sequência abaixo:
 * desenhos no teclado (colunas, diagonais, "zigue-zague"), espelhos e pares.
 * Curta de propósito: o objetivo é barrar o que alguém tentaria primeiro,
 * não adivinhar datas.
 */
export const PINS_OBVIOS: readonly string[] = [
  '112233',
  '332211',
  '445566',
  '778899',
  '998877',
  '111222',
  '000111',
  '123321',
  '321123',
  '654456',
  '112211',
  '147258',
  '258369',
  '147369',
  '159753',
  '357159',
  '951753',
  '789456',
  '456123',
  '741852',
  '963852',
  '147852',
  '102030',
  '010203',
  '123000',
  '000123',
  '123654',
  '314159',
];

/** Cada dígito é o anterior + `passo` (módulo 10, então "789012" e "210987" contam). */
function ehSequencia(pin: string, passo: 1 | -1): boolean {
  for (let i = 1; i < pin.length; i++) {
    if ((Number(pin[i - 1]) + passo + 10) % 10 !== Number(pin[i])) return false;
  }
  return true;
}

/** O PIN é um bloco de 1 a 3 números repetido: "111111", "121212", "101010", "123123", "696969". */
function ehRepeticao(pin: string): boolean {
  for (let bloco = 1; bloco <= 3; bloco++) {
    if (pin.length % bloco !== 0 || pin.length / bloco < 2) continue;
    if (pin === pin.slice(0, bloco).repeat(pin.length / bloco)) return true;
  }
  return false;
}

/**
 * PIN fácil de adivinhar (RN3): todos iguais ou blocos repetidos, sequência
 * crescente ou decrescente (com ou sem volta, inclusive 0123456789 e
 * 9876543210) ou um dos `PINS_OBVIOS`.
 */
export function ehPinObvio(pin: string): boolean {
  return ehRepeticao(pin) || ehSequencia(pin, 1) || ehSequencia(pin, -1) || PINS_OBVIOS.includes(pin);
}

/** `null` quando o PIN pode ser usado. */
export function validarPin(pin: string): ErroPin | null {
  if (!/^\d*$/.test(pin)) return 'nao-numerico';
  if (pin.length < PIN_MIN) return 'curto';
  if (pin.length > PIN_MAX) return 'longo';
  if (ehPinObvio(pin)) return 'obvio';
  return null;
}

/** Só os dígitos, no máximo 12: colar "12 34-56" vira "123456". */
export function limparPin(texto: string): string {
  return texto.replace(/\D/g, '').slice(0, PIN_MAX);
}
