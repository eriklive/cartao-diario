import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Paciente, PerfilTerapeuta } from '@cartao/shared/models';
import { PacientesStore } from '../../../core/terapeuta/pacientes';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { InicioTerapeutaPagina, TEXTO_DADOS_NAO_ABRIRAM } from './inicio';

const T = '2026-10-18T12:00:00.000Z';
const perfil: PerfilTerapeuta = {
  id: 'perfil',
  tipo: 'perfil-terapeuta',
  nome: 'Fernanda',
  ativadoEm: T,
  ultimaMudancaEm: T,
  recentes: [],
  criadoEm: T,
  atualizadoEm: T,
};
const pessoa = (id: string, nome: string) => ({ id, nome }) as Paciente;

async function montar(opcoes: { perfil?: PerfilTerapeuta | null; pacientes?: Paciente[]; recentes?: Paciente[] } = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessaoTerapeuta, useValue: { estado: signal('desbloqueado') } },
      {
        provide: TerapeutaStore,
        useValue: { perfil: signal(opcoes.perfil === undefined ? perfil : opcoes.perfil) },
      },
      {
        provide: PacientesStore,
        useValue: {
          pacientes: signal(opcoes.pacientes ?? []),
          ativos: signal((opcoes.pacientes ?? []).filter((p) => !p.encerradoEm)),
          recentes: signal(opcoes.recentes ?? []),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(InicioTerapeutaPagina);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('Início do modo', () => {
  it('sem pacientes: cartão de primeiro uso e o link Sobre', async () => {
    const el = await montar();
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Olá, Fernanda');
    expect(el.textContent).toContain('Aqui você organiza as pessoas que acompanha');
    expect(el.querySelector('a[href="/terapeuta/sobre"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Abertos recentemente');
  });

  it('com fichas abertas: lista os recentes com iniciais escondidas do leitor de tela', async () => {
    const lista = [pessoa('1', 'Ana Paula'), pessoa('2', 'João')];
    const el = await montar({ pacientes: lista, recentes: lista });
    const itens = [...el.querySelectorAll('section li')].map((li) => li.textContent?.replace(/\s+/g, ' ').trim());
    expect(itens).toEqual(['APAna Paula', 'JOJoão']);
    expect(el.querySelector('cd-iniciais-paciente')?.getAttribute('aria-hidden')).toBe('true');
    expect(el.textContent).not.toContain('Aqui você organiza');
  });

  it('o cartão Pacientes conta só os ativos', async () => {
    const encerrado = { ...pessoa('3', 'Marina'), encerradoEm: '2026-10-01' };
    const el = await montar({ pacientes: [pessoa('1', 'Ana'), pessoa('2', 'João'), encerrado] });
    expect(el.querySelector('a.cd-lista__item[href="/terapeuta/pacientes"]')?.textContent).toContain('2 ativos');
  });

  it('sem conseguir ler o perfil, diz o que fazer', async () => {
    const el = await montar({ perfil: null });
    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe(TEXTO_DADOS_NAO_ABRIRAM);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Olá');
  });
});
