import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { DocumentoBase } from '@cartao/shared/models';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { FichaPacientePagina } from './ficha';

const T = '2026-10-01T12:00:00.000Z';
const ID = '00000000-0000-4000-8000-000000000001';
const PERFIL = {
  id: 'perfil',
  tipo: 'perfil-terapeuta',
  ativadoEm: T,
  ultimaMudancaEm: T,
  recentes: [],
  criadoEm: T,
  atualizadoEm: T,
} as DocumentoBase;
const pessoa = (extras: Record<string, unknown> = {}) =>
  ({
    id: ID,
    tipo: 'paciente',
    nome: 'Ana',
    contatos: [],
    diarioIds: [],
    criadoEm: T,
    atualizadoEm: T,
    ...extras,
  }) as DocumentoBase;

async function montar(documentos: DocumentoBase[]) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'terapeuta/pacientes/:id', component: FichaPacientePagina }], withComponentInputBinding()),
      { provide: SessaoTerapeuta, useValue: { estado: () => 'desbloqueado' } },
    ],
  });
  const store = TestBed.inject(TerapeutaStore);
  store.abrir(documentos, () => Promise.resolve());
  const harness = await RouterTestingHarness.create(`/terapeuta/pacientes/${ID}`);
  await harness.fixture.whenStable();
  const tela = harness.routeNativeElement as HTMLElement;
  return { tela, store };
}

describe('FichaPacientePagina', () => {
  it('mostra os contatos com ligação, o apoio e anota a ficha aberta', async () => {
    const contatos = [{ id: ID, nome: 'Regina', relacao: 'mãe', telefone: '+55 (11) 98765-4321' }];
    const { tela, store } = await montar([PERFIL, pessoa({ contatos, observacao: 'manhã' })]);
    const links = [...tela.querySelectorAll('a[href^="tel:"]')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['tel:+5511987654321', 'tel:188', 'tel:192']);
    expect(tela.querySelector('a.ligar')?.getAttribute('aria-label')).toBe('Ligar para Regina, mãe');
    expect(tela.textContent).toContain('manhã');
    await vi.waitFor(() => expect(store.perfil()?.recentes).toEqual([ID]));
  });

  it('sem contatos, oferece adicionar', async () => {
    const { tela } = await montar([PERFIL, pessoa()]);
    expect(tela.textContent).toContain('Nenhum contato de emergência ainda.');
    expect(tela.textContent).toContain('Adicionar contato');
  });

  it('ficha inexistente', async () => {
    const { tela } = await montar([PERFIL]);
    expect(tela.textContent).toContain('Esta ficha não está mais neste aparelho.');
    expect(tela.querySelector('[aria-label="Mais ações"]')).toBeNull();
  });
});
