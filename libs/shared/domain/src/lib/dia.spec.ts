import type { Dia, Registro } from '@cartao/shared/models';
import { consolidarDia, ehDiaNoModeloNovo } from './dia';

const T = '2026-10-18T21:00:00.000Z';
const DATA = '2026-10-17';

function registro(p: Partial<Registro> = {}): Registro {
  return {
    data: DATA,
    comportamentoId: crypto.randomUUID(),
    intensidade: 2,
    seguiu: false,
    criadoEm: T,
    atualizadoEm: T,
    ...p,
  };
}

function dia(p: Partial<Dia> = {}): Dia {
  return { data: DATA, criadoEm: T, atualizadoEm: T, ...p };
}

describe('consolidarDia', () => {
  it('num dia antigo, usa o maior H e a união das habilidades na ordem do catálogo', () => {
    const registros = [
      registro({ usoHabilidade: 3, habilidades: ['tolerancia.tip'] }),
      registro({ usoHabilidade: 5, habilidades: ['tolerancia.tip', 'interpessoal.dear'] }),
    ];
    expect(consolidarDia(undefined, registros)).toEqual({
      usoHabilidade: 5,
      habilidades: ['interpessoal.dear-man', 'tolerancia.tip'],
      formatoAntigo: true,
    });
  });

  it('junta DEAR e MAN num único DEAR MAN', () => {
    const registros = [registro({ usoHabilidade: 2, habilidades: ['interpessoal.man', 'interpessoal.dear'] })];
    expect(consolidarDia(undefined, registros).habilidades).toEqual(['interpessoal.dear-man']);
  });

  it('num dia antigo só com impulso 0, fica sem H e sem habilidades', () => {
    const registros = [
      registro({ intensidade: 0, usoHabilidade: 0, habilidades: [] }),
      registro({ intensidade: 0, usoHabilidade: 0, habilidades: [] }),
    ];
    expect(consolidarDia(undefined, registros)).toEqual({ usoHabilidade: null, habilidades: [], formatoAntigo: false });
  });

  it('ignora o H dos registros com impulso 0', () => {
    const registros = [registro({ intensidade: 0, usoHabilidade: 7 }), registro({ intensidade: 1, usoHabilidade: 2 })];
    expect(consolidarDia(undefined, registros).usoHabilidade).toBe(2);
  });

  it('ignora registros com lápide e um Dia com lápide', () => {
    const registros = [
      registro({ usoHabilidade: 6, habilidades: ['tolerancia.tip'], removidoEm: T }),
      registro({ usoHabilidade: 1, habilidades: ['atencao-plena.observe'] }),
    ];
    const apagado = dia({ habilidades: [], usoHabilidade: null, removidoEm: T });
    expect(consolidarDia(apagado, registros)).toEqual({
      usoHabilidade: 1,
      habilidades: ['atencao-plena.observe'],
      formatoAntigo: true,
    });
  });

  it('preserva ids desconhecidos, depois dos do catálogo', () => {
    const registros = [registro({ usoHabilidade: 4, habilidades: ['xyz.antiga', 'tolerancia.tip', 'abc.outra'] })];
    expect(consolidarDia(undefined, registros).habilidades).toEqual(['tolerancia.tip', 'xyz.antiga', 'abc.outra']);
    expect(consolidarDia(dia({ habilidades: ['xyz.antiga'] }), []).habilidades).toEqual(['xyz.antiga']);
  });

  it('com o dia no modelo novo, vale o dia mesmo vazio e mesmo com legado nos registros', () => {
    const registros = [registro({ usoHabilidade: 6, habilidades: ['tolerancia.tip'] })];
    expect(consolidarDia(dia({ habilidades: [], usoHabilidade: null }), registros)).toEqual({
      usoHabilidade: null,
      habilidades: [],
      formatoAntigo: false,
    });
    expect(consolidarDia(dia({ habilidades: [] }), registros).usoHabilidade).toBeNull();
  });

  it('com o dia no modelo novo, canoniza as habilidades do dia', () => {
    const d = dia({ usoHabilidade: 0, habilidades: ['tolerancia.tip', 'interpessoal.dear', 'interpessoal.man'] });
    expect(consolidarDia(d, [])).toEqual({
      usoHabilidade: 0,
      habilidades: ['tolerancia.tip', 'interpessoal.dear-man'],
      formatoAntigo: false,
    });
  });

  it('um Dia só com "Concluir" ainda é formato antigo', () => {
    const registros = [registro({ usoHabilidade: 5, habilidades: ['tolerancia.tip'] })];
    expect(consolidarDia(dia({ concluidoEm: T }), registros)).toMatchObject({ usoHabilidade: 5, formatoAntigo: true });
  });

  it('dia sem nada', () => {
    expect(consolidarDia(undefined, [])).toEqual({ usoHabilidade: null, habilidades: [], formatoAntigo: false });
  });
});

describe('ehDiaNoModeloNovo', () => {
  it('é novo quando o Dia tem habilidades definidas, mesmo vazias', () => {
    expect(ehDiaNoModeloNovo(undefined)).toBe(false);
    expect(ehDiaNoModeloNovo(dia({ concluidoEm: T }))).toBe(false);
    expect(ehDiaNoModeloNovo(dia({ anotacao: 'oi' }))).toBe(false);
    expect(ehDiaNoModeloNovo(dia({ habilidades: [] }))).toBe(true);
    expect(ehDiaNoModeloNovo(dia({ habilidades: [], removidoEm: T }))).toBe(false);
  });
});
