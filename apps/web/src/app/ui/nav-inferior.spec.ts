import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ABAS_DIARIO, type Aba, NavInferior, abaCasa } from './nav-inferior';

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

describe('abaCasa no modo terapeuta', () => {
  const inicio = { prefixos: ['/terapeuta'], exata: true };
  const pacientes = { prefixos: ['/terapeuta/pacientes'], exata: false };

  it('Início só casa com /terapeuta; Pacientes casa com a lista e a ficha', () => {
    expect(abaCasa(inicio, '/terapeuta')).toBe(true);
    expect(abaCasa(inicio, '/terapeuta/pacientes')).toBe(false);
    expect(abaCasa(pacientes, '/terapeuta/pacientes')).toBe(true);
    expect(abaCasa(pacientes, '/terapeuta/pacientes/abc123')).toBe(true);
    expect(abaCasa(pacientes, '/terapeuta')).toBe(false);
  });
});

describe('cd-nav-inferior', () => {
  const ABAS_TERAPEUTA: Aba[] = [
    { rota: '/terapeuta', rotulo: 'Início', icone: 'hoje', exata: true, prefixos: ['/terapeuta'] },
    {
      rota: '/terapeuta/pacientes',
      rotulo: 'Pacientes',
      icone: 'pessoas',
      exata: false,
      prefixos: ['/terapeuta/pacientes'],
    },
    { rota: '/terapeuta/ajustes', rotulo: 'Ajustes', icone: 'ajustes', exata: false, prefixos: ['/terapeuta/ajustes'] },
  ];

  @Component({ template: '' })
  class Vazia {}

  async function montar(url: string, abas?: Aba[]) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', component: Vazia }])] });
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(NavInferior);
    if (abas) fixture.componentRef.setInput('abas', abas);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('sem abas, mostra as 4 do diário em 4 colunas', async () => {
    const el = await montar('/semana/2026-10-12');
    const links = [...el.querySelectorAll('a')];
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Hoje', 'Semana', 'Exportar', 'Ajustes']);
    expect(el.querySelector('ul')?.style.getPropertyValue('--cd-nav-colunas')).toBe('4');
    expect(el.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('Semana');
    expect(ABAS_DIARIO).toHaveLength(4);
  });

  it('com 3 abas por input, tem 3 colunas e aria-current na aba ativa', async () => {
    const el = await montar('/terapeuta/pacientes/abc', ABAS_TERAPEUTA);
    const links = [...el.querySelectorAll('a')];
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Início', 'Pacientes', 'Ajustes']);
    expect(el.querySelector('ul')?.style.getPropertyValue('--cd-nav-colunas')).toBe('3');
    const atual = el.querySelectorAll('[aria-current="page"]');
    expect(atual).toHaveLength(1);
    expect(atual[0].textContent?.trim()).toBe('Pacientes');
  });
});
