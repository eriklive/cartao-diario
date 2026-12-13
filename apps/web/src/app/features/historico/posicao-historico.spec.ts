import type { GrupoDoHistorico } from '@cartao/shared/domain';
import { PosicaoHistorico, alvoNoHistorico, lotesParaGrupo } from './posicao-historico';

/** Semana com um dia de registro, uma sequência recolhida e um dia sem registro. */
const semana = (inicio: string, fim: string, dia: string, sequencia: [string, string]): GrupoDoHistorico => ({
  tipo: 'semana',
  inicio,
  fim,
  periodo: '',
  estaSemana: false,
  contagem: '',
  fechada: false,
  itens: [
    { tipo: 'dia', resumo: { data: dia } as never },
    { tipo: 'sequencia', inicio: sequencia[0], fim: sequencia[1], dias: 3, texto: '' },
  ],
});

const vazias = (inicio: string, fim: string): GrupoDoHistorico => ({
  tipo: 'semanas-vazias',
  inicio,
  fim,
  semanas: 2,
  titulo: '',
  periodo: '',
});

/** 9 grupos, do mais recente (19–25 out) para o mais antigo. */
const GRUPOS: GrupoDoHistorico[] = [
  semana('2026-10-19', '2026-10-25', '2026-10-22', ['2026-10-19', '2026-10-21']),
  semana('2026-10-12', '2026-10-18', '2026-10-18', ['2026-10-12', '2026-10-14']),
  semana('2026-10-05', '2026-10-11', '2026-10-11', ['2026-10-05', '2026-10-07']),
  semana('2026-09-28', '2026-10-04', '2026-10-04', ['2026-09-28', '2026-09-30']),
  vazias('2026-09-14', '2026-09-27'),
  semana('2026-09-07', '2026-09-13', '2026-09-13', ['2026-09-07', '2026-09-09']),
  semana('2026-08-31', '2026-09-06', '2026-09-06', ['2026-08-31', '2026-09-02']),
  semana('2026-08-24', '2026-08-30', '2026-08-30', ['2026-08-24', '2026-08-26']),
  semana('2026-08-17', '2026-08-23', '2026-08-23', ['2026-08-17', '2026-08-19']),
];

describe('alvoNoHistorico', () => {
  it('acha a linha do dia, a sequência recolhida que contém o dia ou o bloco de semanas vazias', () => {
    expect(alvoNoHistorico(GRUPOS, '2026-10-22')).toEqual({ grupo: 0, id: 'dia-2026-10-22' });
    expect(alvoNoHistorico(GRUPOS, '2026-10-13')).toEqual({ grupo: 1, id: 'sequencia-2026-10-12' });
    expect(alvoNoHistorico(GRUPOS, '2026-09-20')).toEqual({ grupo: 4, id: 'vazias-2026-09-14' });
    expect(alvoNoHistorico(GRUPOS, '2026-08-23')).toEqual({ grupo: 8, id: 'dia-2026-08-23' });
  });

  it('fora da lista (antes do começo ou dia que não está na semana): null', () => {
    expect(alvoNoHistorico(GRUPOS, '2026-08-01')).toBeNull();
    expect(alvoNoHistorico(GRUPOS, '2026-10-24')).toBeNull();
  });
});

describe('lotesParaGrupo', () => {
  it('conta lotes de 4 grupos', () => {
    expect([0, 3, 4, 7, 8].map((i) => lotesParaGrupo(i))).toEqual([1, 1, 2, 2, 3]);
  });
});

describe('PosicaoHistorico', () => {
  it('lotes necessários para o dia: o maior entre os que estavam abertos e os que contêm o dia', () => {
    const posicao = new PosicaoHistorico();
    expect(posicao.lotesPara(GRUPOS, null)).toBe(1);
    expect(posicao.lotesPara(GRUPOS, '2026-10-22')).toBe(1);
    expect(posicao.lotesPara(GRUPOS, '2026-09-13')).toBe(2);
    expect(posicao.lotesPara(GRUPOS, '2026-08-23')).toBe(3);
    posicao.lembrarLotes(3);
    expect(posicao.lotesPara(GRUPOS, '2026-10-22')).toBe(3);
    expect(posicao.lotesPara(GRUPOS, '2026-08-01')).toBe(3);
  });

  it('o dia em foco vale para uma volta só: usar limpa', () => {
    const posicao = new PosicaoHistorico();
    expect(posicao.diaEmFoco).toBeNull();
    posicao.lembrarDia('2026-10-11');
    posicao.lembrarDia('2026-10-12');
    expect(posicao.usarDiaEmFoco()).toBe('2026-10-12');
    expect(posicao.diaEmFoco).toBeNull();
    expect(posicao.usarDiaEmFoco()).toBeNull();
  });

  it('lotes ficam entre 1 e inteiros', () => {
    const posicao = new PosicaoHistorico();
    posicao.lembrarLotes(0);
    expect(posicao.lotes).toBe(1);
    posicao.lembrarLotes(2.7);
    expect(posicao.lotes).toBe(2);
  });
});
