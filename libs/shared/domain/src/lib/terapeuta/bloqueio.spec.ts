import { AVISO_INATIVIDADE_MS, ConfigBloqueioSchema, type ConfigBloqueio } from '@cartao/shared/models';
import { deveBloquearAoVoltar, momentoDoAviso, tempoFora } from './bloqueio';

describe('bloqueio automático', () => {
  it('padrões: 1 min ao sair, 5 min sem uso, aviso 30 s antes', () => {
    expect(ConfigBloqueioSchema.parse({})).toEqual({ aoSairMs: 60_000, semUsoMs: 300_000 });
    expect(AVISO_INATIVIDADE_MS).toBe(30_000);
    expect(ConfigBloqueioSchema.safeParse({ aoSairMs: 30_000 }).success).toBe(false);
    expect(ConfigBloqueioSchema.safeParse({ semUsoMs: 0 }).success).toBe(false);
  });

  it('tempo fora usa o maior entre relógio e monotônico', () => {
    const saida = { relogio: 1_000_000, monotonico: 5_000 };
    expect(tempoFora(saida, { relogio: 1_061_000, monotonico: 66_000 })).toBe(61_000);
    // relógio voltou 1 hora: vale o monotônico
    expect(tempoFora(saida, { relogio: 1_000_000 - 3_600_000, monotonico: 66_000 })).toBe(61_000);
    // monotônico parado com a tela apagada: vale o relógio
    expect(tempoFora(saida, { relogio: 1_120_000, monotonico: 5_100 })).toBe(120_000);
    expect(tempoFora(saida, { relogio: 0, monotonico: 0 })).toBe(0);
  });

  it('bloqueia ao voltar conforme o tempo escolhido', () => {
    const umMinuto: ConfigBloqueio = { aoSairMs: 60_000, semUsoMs: 300_000 };
    expect(deveBloquearAoVoltar(59_000, umMinuto)).toBe(false);
    expect(deveBloquearAoVoltar(61_000, umMinuto)).toBe(true);
    const imediato: ConfigBloqueio = { aoSairMs: 0, semUsoMs: 300_000 };
    expect(deveBloquearAoVoltar(0, imediato)).toBe(true);
    expect(deveBloquearAoVoltar(500, imediato)).toBe(true);
  });

  it('aviso de inatividade 30 s antes de bloquear', () => {
    expect(momentoDoAviso({ aoSairMs: 60_000, semUsoMs: 300_000 })).toBe(270_000);
    expect(momentoDoAviso({ aoSairMs: 60_000, semUsoMs: 120_000 })).toBe(90_000);
  });
});
