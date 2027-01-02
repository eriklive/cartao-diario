import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { DocumentoBase } from '@cartao/shared/models';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { Avisos } from '../../../ui/avisos';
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
      provideRouter(
        [
          { path: 'terapeuta/pacientes/:id', component: FichaPacientePagina },
          { path: '**', children: [] },
        ],
        withComponentInputBinding(),
      ),
      { provide: SessaoTerapeuta, useValue: { estado: () => 'desbloqueado' } },
    ],
  });
  const store = TestBed.inject(TerapeutaStore);
  store.abrir(documentos, () => Promise.resolve());
  const harness = await RouterTestingHarness.create(`/terapeuta/pacientes/${ID}`);
  await harness.fixture.whenStable();
  const tela = harness.routeNativeElement as HTMLElement;
  const estabilizar = async () => {
    await new Promise((ok) => setTimeout(ok));
    harness.fixture.detectChanges();
  };
  const clicar = async (texto: string) => {
    [...tela.querySelectorAll('button')].find((b) => b.textContent?.trim() === texto)?.click();
    await estabilizar();
  };
  return { tela, store, clicar, estabilizar, router: TestBed.inject(Router), avisos: TestBed.inject(Avisos) };
}

describe('FichaPacientePagina', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
  });

  it('encerra com confirmação e "Desfazer" traz de volta', async () => {
    const t = await montar([PERFIL, pessoa()]);
    await t.clicar('Encerrar acompanhamento');
    expect(t.tela.textContent).toContain('Encerrar o acompanhamento de Ana?');
    await t.clicar('Encerrar');
    expect(t.tela.textContent).toContain('Acompanhamento encerrado em');
    const aviso = t.avisos.lista().at(-1);
    expect(aviso?.texto).toBe('Acompanhamento de Ana encerrado.');
    aviso?.acoes[0].executar();
    await t.estabilizar();
    expect(t.tela.textContent).not.toContain('Acompanhamento encerrado em');
  });

  it('apagar de vez exige o nome; sem acento e caixa serve', async () => {
    const t = await montar([PERFIL, pessoa({ nome: 'João', encerradoEm: '2026-10-02' })]);
    await t.clicar('Apagar de vez');
    const campo = t.tela.querySelector('#nome-para-apagar') as HTMLInputElement;
    const digitar = async (texto: string) => {
      campo.value = texto;
      campo.dispatchEvent(new Event('input'));
      await t.estabilizar();
    };
    const confirmar = async () => {
      campo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      await t.estabilizar();
    };
    await digitar('Maria');
    await confirmar();
    expect(t.tela.textContent).toContain('O nome não confere. Digite João, como está na ficha.');
    expect(t.store.documentos()).toHaveLength(2);

    await digitar('joao');
    await confirmar();
    expect(t.store.documentos()).toHaveLength(1);
    expect(t.router.url).toBe('/terapeuta/pacientes?aba=encerrados');
    expect(t.avisos.lista().at(-1)?.texto).toBe('João foi apagado(a) deste aparelho.');
  });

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
