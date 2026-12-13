import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { EspelhoAnotacao, PREFIXO_ESPELHO_ANOTACAO } from './espelho-anotacao';

function criar(janela?: unknown) {
  TestBed.resetTestingModule();
  if (janela !== undefined) {
    TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: { defaultView: janela } }] });
  }
  return TestBed.inject(EspelhoAnotacao);
}

describe('EspelhoAnotacao', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('escreve, lista os pendentes por data e apaga', () => {
    const espelho = criar();
    espelho.escrever('2026-12-09', 'b');
    espelho.escrever('2026-12-08', 'a');
    localStorage.setItem('cd.outra', 'x');
    expect(espelho.pendentes()).toEqual([
      { data: '2026-12-08', texto: 'a' },
      { data: '2026-12-09', texto: 'b' },
    ]);
    espelho.apagar('2026-12-08');
    espelho.apagar('2026-12-09', 'outro texto');
    expect(espelho.pendentes()).toEqual([{ data: '2026-12-09', texto: 'b' }]);
    espelho.limparTodos();
    expect(espelho.pendentes()).toEqual([]);
    expect(localStorage.getItem('cd.outra')).toBe('x');
  });

  it('descarta espelho com data inválida ou texto acima do limite', () => {
    const espelho = criar();
    localStorage.setItem(PREFIXO_ESPELHO_ANOTACAO + '2026-13-40', 'x');
    localStorage.setItem(PREFIXO_ESPELHO_ANOTACAO + '2026-12-09', 'a'.repeat(4001));
    expect(espelho.pendentes()).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it('sem localStorage (ausente ou bloqueado), segue sem espelho e sem erro', () => {
    for (const janela of [
      null,
      {},
      {
        get localStorage(): Storage {
          throw new DOMException('Bloqueado', 'SecurityError');
        },
      },
    ]) {
      const espelho = criar(janela);
      expect(() => espelho.escrever('2026-12-09', 'x')).not.toThrow();
      expect(() => espelho.apagar('2026-12-09')).not.toThrow();
      expect(espelho.pendentes()).toEqual([]);
      expect(() => espelho.limparTodos()).not.toThrow();
    }
  });

  it('cota cheia ao escrever: sem erro', () => {
    const espelho = criar();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Cheio', 'QuotaExceededError');
    });
    expect(() => espelho.escrever('2026-12-09', 'x')).not.toThrow();
  });
});
