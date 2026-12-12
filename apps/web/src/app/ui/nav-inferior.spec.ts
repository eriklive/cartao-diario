import { abaCasa } from './nav-inferior';

describe('abaCasa', () => {
  const semana = { prefixos: ['/semana', '/historico'], exata: false };
  const hoje = { prefixos: ['/hoje'], exata: true };

  it('a aba Semana fica ativa no fechamento e no Histórico', () => {
    expect(abaCasa(semana, '/semana')).toBe(true);
    expect(abaCasa(semana, '/semana/2026-10-12')).toBe(true);
    expect(abaCasa(semana, '/historico')).toBe(true);
    expect(abaCasa(semana, '/historico?x=1')).toBe(true);
    expect(abaCasa(semana, '/semanas')).toBe(false);
    expect(abaCasa(semana, '/hoje')).toBe(false);
  });

  it('aba exata só casa com a própria rota', () => {
    expect(abaCasa(hoje, '/hoje')).toBe(true);
    expect(abaCasa(hoje, '/hoje#topo')).toBe(true);
    expect(abaCasa(hoje, '/hoje/outra')).toBe(false);
  });
});
