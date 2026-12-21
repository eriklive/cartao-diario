import { PIN_MAX, PIN_MIN } from '@cartao/shared/models';
import { PINS_OBVIOS, TEXTO_PIN_MAXIMO, TEXTO_PIN_OBVIO, ehPinObvio, limparPin, validarPin } from './pin';

describe('PIN do modo terapeuta', () => {
  it('tem de 6 a 12 números', () => {
    expect(PIN_MIN).toBe(6);
    expect(PIN_MAX).toBe(12);
    expect(validarPin('48291')).toBe('curto');
    expect(validarPin('')).toBe('curto');
    expect(validarPin('4829157302641')).toBe('longo');
    expect(validarPin('482915730264')).toBeNull();
  });

  it('só aceita números', () => {
    expect(validarPin('12a456')).toBe('nao-numerico');
    expect(validarPin('482 915')).toBe('nao-numerico');
    expect(validarPin('４８２９１５')).toBe('nao-numerico');
  });

  it.each(['111111', '000000', '123456', '987654', '012345', '121212', '0123456789', '9876543210', '789012', '210987'])(
    'barra o PIN óbvio %s',
    (pin) => {
      expect(validarPin(pin)).toBe('obvio');
    },
  );

  it.each(['112233', '123123', '000000', '101010', '123321', '112211', '147258', '159753', '789456', '696969'])(
    'barra o PIN da lista fixa %s',
    (pin) => {
      expect(ehPinObvio(pin)).toBe(true);
    },
  );

  it('barra blocos repetidos de 1 a 3 números em qualquer tamanho', () => {
    expect(ehPinObvio('77777777')).toBe(true);
    expect(ehPinObvio('45454545')).toBe(true);
    expect(ehPinObvio('582582')).toBe(true);
    expect(ehPinObvio('582582582582')).toBe(true);
  });

  it.each(['482915', '730264', '591837', '264809', '908172'])('aceita o PIN não óbvio %s', (pin) => {
    expect(validarPin(pin)).toBeNull();
  });

  it('a lista fixa só tem PINs válidos de 6 números', () => {
    for (const pin of PINS_OBVIOS) expect(pin).toMatch(/^\d{6}$/);
  });

  it('limpa o que foi colado: só dígitos, no máximo 12', () => {
    expect(limparPin('12 34 56')).toBe('123456');
    expect(limparPin('12-34-56')).toBe('123456');
    expect(limparPin(' 48.29\t15 ')).toBe('482915');
    expect(limparPin('1234567890123456')).toBe('123456789012');
    expect(limparPin('abc')).toBe('');
  });

  it('tem os textos da UX', () => {
    expect(TEXTO_PIN_OBVIO).toBe('Esse PIN é fácil de adivinhar (números repetidos ou em sequência). Escolha outro.');
    expect(TEXTO_PIN_MAXIMO).toBe('Máximo de 12 números.');
  });
});
