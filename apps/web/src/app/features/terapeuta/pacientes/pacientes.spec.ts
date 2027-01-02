import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Paciente } from '@cartao/shared/models';
import { PacientesStore } from '../../../core/terapeuta/pacientes';
import { SessaoTerapeuta, type EstadoSessao } from '../../../core/terapeuta/sessao-terapeuta';
import { EstadoListaPacientes } from './estado-lista';
import { PacientesPagina } from './pacientes';

const pessoa = (id: string, nome: string, encerradoEm?: string) => ({ id, nome, encerradoEm }) as Paciente;
const TODOS = [pessoa('1', 'João'), pessoa('2', 'Ana'), pessoa('3', 'Marina', '2026-11-02')];

async function montar(url = '/terapeuta/pacientes') {
  const estado = signal<EstadoSessao>('desbloqueado');
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'terapeuta/pacientes', component: PacientesPagina }]),
      { provide: SessaoTerapeuta, useValue: { estado } },
      { provide: PacientesStore, useValue: { pacientes: signal(TODOS) } },
    ],
  });
  const harness = await RouterTestingHarness.create(url);
  const el = () => harness.routeNativeElement as HTMLElement;
  const nomes = () => [...el().querySelectorAll('ul.cd-lista .nome')].map((e) => e.textContent?.trim());
  const buscar = async (termo: string) => {
    const campo = el().querySelector('input[type="search"]') as HTMLInputElement;
    campo.value = termo;
    campo.dispatchEvent(new Event('input'));
    await harness.fixture.whenStable();
  };
  const anuncio = () => el().querySelector('[aria-live="polite"]')?.textContent?.trim();
  const abaAtual = () => el().querySelector('.aba[aria-current="page"]')?.getAttribute('aria-label');
  return { harness, el, nomes, buscar, anuncio, abaAtual, estado, router: TestBed.inject(Router) };
}

describe('lista de pacientes', () => {
  it('abre em Ativos, em A-Z, com a contagem nas duas abas', async () => {
    const t = await montar();
    expect(t.abaAtual()).toBe('Ativos, 2 pacientes');
    expect([...t.el().querySelectorAll('.aba')].map((a) => a.textContent?.trim())).toEqual([
      'Ativos (2)',
      'Encerrados (1)',
    ]);
    expect(t.nomes()).toEqual(['Ana', 'João']);
  });

  it('em Encerrados, mostra a data do encerramento', async () => {
    const t = await montar('/terapeuta/pacientes?aba=encerrados');
    expect(t.abaAtual()).toBe('Encerrados, 1 paciente');
    expect(t.el().textContent).toContain('encerrado em 02/11/2026');
  });

  it('busca sem acento e anuncia só depois de a pessoa parar de digitar', async () => {
    const t = await montar();
    await t.buscar('joao');
    expect(t.nomes()).toEqual(['João']);
    expect(t.anuncio()).toBe('');
    await vi.waitFor(() => expect(t.anuncio()).toBe('1 paciente encontrado'), { timeout: 2000 });
    expect(t.router.url).toBe('/terapeuta/pacientes');
  });

  it('sem resultado: oferece limpar e procurar na outra aba só se houver lá', async () => {
    const t = await montar();
    await t.buscar('mari');
    expect(t.el().textContent).toContain('Nenhum paciente ativo com “mari”.');
    expect(t.el().textContent).toContain('Procurar em Encerrados');
    await t.buscar('xyz');
    expect(t.el().textContent).not.toContain('Procurar em');
    const limpar = [...t.el().querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Limpar busca');
    limpar?.click();
    await t.harness.fixture.whenStable();
    expect(t.nomes()).toEqual(['Ana', 'João']);
  });

  it('guarda a busca para a volta e esquece ao bloquear', async () => {
    const t = await montar();
    await t.buscar('ana');
    const estado = TestBed.inject(EstadoListaPacientes);
    expect(estado.busca()).toBe('ana');
    t.estado.set('bloqueado');
    await t.harness.fixture.whenStable();
    expect(estado.busca()).toBe('');
  });
});
