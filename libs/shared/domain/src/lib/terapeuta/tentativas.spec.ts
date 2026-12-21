import type { Tentativas } from '@cartao/shared/models';
import {
  PAUSAS_MS,
  estadoTentativas,
  normalizarTentativas,
  registrarAcerto,
  registrarErro,
  semTentativas,
  textoPausa,
  textoPinIncorreto,
} from './tentativas';

const T0 = new Date('2026-12-21T12:00:00.000Z');
const depois = (ms: number) => new Date(T0.getTime() + ms);

function errar(vezes: number, agora = T0): Tentativas {
  let t = semTentativas();
  for (let i = 0; i < vezes; i++) t = registrarErro(t, agora);
  return t;
}

describe('tentativas de PIN', () => {
  it('até 4 erros seguidos não há pausa', () => {
    expect(estadoTentativas(semTentativas(), T0)).toEqual({ emPausa: false, restanteMs: 0, faltamAntesDaPausa: 5 });
    const t = errar(4);
    expect(t.pausaAte).toBeUndefined();
    expect(estadoTentativas(t, T0)).toEqual({ emPausa: false, restanteMs: 0, faltamAntesDaPausa: 1 });
    expect(estadoTentativas(errar(2), T0).faltamAntesDaPausa).toBe(3);
  });

  it('pausas crescentes: 5º 30 s, 6º 60 s, 7º 300 s, 8º e 9º 900 s', () => {
    expect(PAUSAS_MS).toEqual([30_000, 60_000, 300_000, 900_000]);
    let t = errar(4);
    for (const esperado of [30_000, 60_000, 300_000, 900_000, 900_000]) {
      t = registrarErro(t, T0);
      expect(t.pausaMs).toBe(esperado);
      expect(t.pausaAte).toBe(depois(esperado).toISOString());
      expect(estadoTentativas(t, T0)).toEqual({ emPausa: true, restanteMs: esperado, faltamAntesDaPausa: 1 });
    }
    expect(t.erros).toBe(9);
  });

  it('a pausa acaba no tempo', () => {
    const t = errar(5);
    expect(estadoTentativas(t, depois(2_000)).restanteMs).toBe(28_000);
    expect(estadoTentativas(t, depois(30_000)).emPausa).toBe(false);
  });

  it('relógio voltando 1 hora não estica a pausa além de 30 s', () => {
    const t = errar(5);
    const estado = estadoTentativas(t, depois(-3_600_000));
    expect(estado.emPausa).toBe(true);
    expect(estado.restanteMs).toBeLessThanOrEqual(30_000);
  });

  it('relógio avançando acaba a pausa', () => {
    expect(estadoTentativas(errar(5), depois(3_600_000))).toMatchObject({ emPausa: false, restanteMs: 0 });
  });

  it('normaliza o fim da pausa quando o relógio voltou', () => {
    const t = errar(5);
    const voltou = depois(-3_600_000);
    const n = normalizarTentativas(t, voltou);
    expect(n.pausaAte).toBe(new Date(voltou.getTime() + 30_000).toISOString());
    expect(estadoTentativas(n, new Date(voltou.getTime() + 30_000)).emPausa).toBe(false);
    expect(normalizarTentativas(t, depois(1_000))).toBe(t);
    expect(normalizarTentativas(errar(2), T0)).toEqual(errar(2));
  });

  it('acertar zera tudo', () => {
    expect(registrarAcerto()).toEqual({ erros: 0 });
  });

  it('textos do erro e da pausa', () => {
    expect(textoPinIncorreto(3)).toBe('PIN incorreto. Mais 3 tentativas antes de uma pausa de 30 segundos.');
    expect(textoPinIncorreto(1)).toBe('PIN incorreto. Mais 1 tentativa antes de uma pausa de 30 segundos.');
    expect(textoPausa(28_000)).toBe('0:28');
    expect(textoPausa(27_100)).toBe('0:28');
    expect(textoPausa(5_000)).toBe('0:05');
    expect(textoPausa(290_000)).toBe('4 min 50 s');
    expect(textoPausa(60_000)).toBe('1 min');
    expect(textoPausa(900_000)).toBe('15 min');
  });
});
