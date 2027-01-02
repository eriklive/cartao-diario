import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ConfigBloqueio } from '@cartao/shared/models';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { Avisos } from '../../../ui/avisos';
import { BloqueioAutomaticoPagina, TEXTO_BLOQUEIO_FALHOU, TEXTO_BLOQUEIO_SALVO } from './bloqueio';
import { resumoBloqueio } from './textos';

async function montar() {
  const bloqueio = signal<ConfigBloqueio>({ aoSairMs: 60_000, semUsoMs: 300_000 });
  const sessao = {
    bloqueio,
    bloquear: vi.fn(),
    definirBloqueio: vi.fn(async (c: ConfigBloqueio) => bloqueio.set(c)),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: SessaoTerapeuta, useValue: sessao }],
  });
  const fixture = TestBed.createComponent(BloqueioAutomaticoPagina);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const radio = (grupo: string, rotulo: string) => {
    const label = [...el.querySelectorAll('label')].find(
      (l) => l.textContent?.trim() === rotulo && l.querySelector(`input[name="${grupo}"]`),
    );
    return label?.querySelector('input') as HTMLInputElement;
  };
  const escolher = async (grupo: string, rotulo: string) => {
    radio(grupo, rotulo).click();
    await fixture.whenStable();
  };
  const avisos = () =>
    TestBed.inject(Avisos)
      .lista()
      .map((a) => a.texto);
  return { el, sessao, radio, escolher, avisos };
}

describe('bloqueio automático (ajustes)', () => {
  it('só as opções permitidas: nada acima de 5 minutos nem "nunca"', async () => {
    const t = await montar();
    const rotulos = [...t.el.querySelectorAll('label')].map((l) => l.textContent?.trim());
    expect(rotulos).toEqual([
      'Imediatamente',
      'Depois de 1 minuto',
      'Depois de 5 minutos',
      'Depois de 2 minutos',
      'Depois de 5 minutos',
    ]);
    expect(t.radio('ao-sair', 'Depois de 1 minuto').checked).toBe(true);
    expect(t.radio('sem-uso', 'Depois de 5 minutos').checked).toBe(true);
  });

  it('grava na hora e diz "Salvo."', async () => {
    const t = await montar();
    await t.escolher('ao-sair', 'Imediatamente');
    await t.escolher('sem-uso', 'Depois de 2 minutos');
    expect(t.sessao.definirBloqueio).toHaveBeenLastCalledWith({ aoSairMs: 0, semUsoMs: 120_000 });
    expect(t.avisos()).toContain(TEXTO_BLOQUEIO_SALVO);
  });

  it('falha ao gravar: avisa e volta à escolha que vale', async () => {
    const t = await montar();
    t.sessao.definirBloqueio.mockRejectedValueOnce(new Error('cheio'));
    await t.escolher('ao-sair', 'Imediatamente');
    expect(t.avisos()).toEqual([TEXTO_BLOQUEIO_FALHOU]);
    expect(t.radio('ao-sair', 'Depois de 1 minuto').checked).toBe(true);
  });

  it('o resumo de Ajustes reflete a escolha', () => {
    expect(resumoBloqueio({ aoSairMs: 60_000, semUsoMs: 300_000 })).toBe('Ao sair: 1 min · Sem uso: 5 min');
    expect(resumoBloqueio({ aoSairMs: 0, semUsoMs: 120_000 })).toBe('Ao sair: imediatamente · Sem uso: 2 min');
  });
});
