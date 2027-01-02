import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { DocumentoBase } from '@cartao/shared/models';
import { confirmarSaida } from '../../../core/guardas';
import { PacientesStore } from '../../../core/terapeuta/pacientes';
import { SessaoTerapeuta, type EstadoSessao } from '../../../core/terapeuta/sessao-terapeuta';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { Avisos } from '../../../ui/avisos';
import { EditarPacientePagina } from './editar';
import { TEXTO_FALHA_FICHA } from './textos';

const T = '2026-10-01T12:00:00.000Z';
const ID = '00000000-0000-4000-8000-000000000001';
const CONTATO = '00000000-0000-4000-8000-000000000002';
const PERFIL = {
  id: 'perfil',
  tipo: 'perfil-terapeuta',
  ativadoEm: T,
  ultimaMudancaEm: T,
  recentes: [],
  criadoEm: T,
  atualizadoEm: T,
} as DocumentoBase;
const ANA = {
  id: ID,
  tipo: 'paciente',
  nome: 'Ana',
  contatos: [{ id: CONTATO, nome: 'Regina', telefone: '11987654321' }],
  diarioIds: [],
  criadoEm: T,
  atualizadoEm: T,
} as DocumentoBase;

async function montar() {
  const estado = signal<EstadoSessao>('desbloqueado');
  const gravar = vi.fn((_salvar: DocumentoBase[], _remover: string[]) => Promise.resolve());
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          {
            path: 'terapeuta/pacientes/:id/editar',
            component: EditarPacientePagina,
            canDeactivate: [confirmarSaida],
          },
          { path: '**', children: [] },
        ],
        withComponentInputBinding(),
      ),
      { provide: SessaoTerapeuta, useValue: { estado } },
    ],
  });
  TestBed.inject(TerapeutaStore).abrir([PERFIL, ANA], gravar);
  const harness = await RouterTestingHarness.create(`/terapeuta/pacientes/${ID}/editar`);
  const tela = harness.routeNativeElement as HTMLElement;
  const estabilizar = async (ms = 0) => {
    await new Promise((ok) => setTimeout(ok, ms));
    harness.fixture.detectChanges();
  };
  await estabilizar();
  const digitar = async (seletor: string, texto: string) => {
    const campo = tela.querySelector<HTMLInputElement>(seletor) as HTMLInputElement;
    campo.value = texto;
    campo.dispatchEvent(new Event('input'));
    await estabilizar();
  };
  const clicar = async (texto: string) => {
    [...tela.querySelectorAll('button')].find((b) => b.textContent?.trim() === texto)?.click();
    await estabilizar();
  };
  const pacientes = TestBed.inject(PacientesStore);
  return {
    tela,
    gravar,
    estado,
    estabilizar,
    digitar,
    clicar,
    ana: () => pacientes.pacientes()[0],
    status: () => tela.querySelector('[role=status]')?.textContent?.trim(),
    router: TestBed.inject(Router),
  };
}

describe('EditarPacientePagina', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
  });

  it('grava sozinha depois de uma pausa e diz "Salvo"', async () => {
    const t = await montar();
    await t.digitar('textarea', 'manhã');
    expect(t.status()).toBe('Salvando…');
    expect(t.gravar).not.toHaveBeenCalled();
    await t.estabilizar(600);
    expect(t.ana().observacao).toBe('manhã');
    expect(t.status()).toBe('Salvo');
  });

  it('a gravação automática não mexe no que está sendo digitado', async () => {
    const t = await montar();
    await t.digitar('input', 'Ana ');
    const nome = t.tela.querySelector<HTMLInputElement>('input') as HTMLInputElement;
    await t.digitar('textarea', 'manhã');
    await t.estabilizar(600);
    expect(t.ana().observacao).toBe('manhã');
    expect(nome.value).toBe('Ana ');
  });

  it('a gravação automática mantém o telefone pela metade na tela', async () => {
    const t = await montar();
    await t.digitar('input[type=tel]', '123');
    await t.digitar('textarea', 'manhã');
    await t.estabilizar(600);
    expect(t.ana().observacao).toBe('manhã');
    expect(t.tela.querySelector<HTMLInputElement>('input[type=tel]')?.value).toBe('123');
  });

  it('grava na hora quando o app é escondido', async () => {
    const t = await montar();
    await t.digitar('textarea', 'manhã');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    await t.estabilizar();
    Reflect.deleteProperty(document, 'visibilityState');
    expect(t.ana().observacao).toBe('manhã');
  });

  it('telefone pela metade: mantém o que estava; ao sair, pergunta', async () => {
    const t = await montar();
    await t.digitar('input[type=tel]', '123');
    await t.estabilizar(600);
    expect(t.ana().contatos[0].telefone).toBe('11987654321');
    expect(t.status()).toBe('Não salvo');

    const corrigir = t.router.navigateByUrl('/fora');
    await t.estabilizar();
    expect(t.tela.textContent).toContain('O telefone de Regina está incompleto');
    await t.clicar('Corrigir');
    expect(await corrigir).toBe(false);

    const sair = t.router.navigateByUrl('/fora');
    await t.estabilizar();
    await t.clicar('Sair sem esse contato');
    expect(await sair).toBe(true);
    expect(t.ana().contatos).toEqual([]);
  });

  it('falha ao gravar: "Não salvo", alerta e o texto continua', async () => {
    const t = await montar();
    t.gravar.mockImplementation(() => Promise.reject(new Error('cheio')));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await t.digitar('textarea', 'manhã');
    await t.estabilizar(600);
    const avisos = TestBed.inject(Avisos);
    expect(t.status()).toBe('Não salvo');
    expect(avisos.lista().at(-1)?.texto).toBe(TEXTO_FALHA_FICHA);
    expect(t.tela.querySelector('textarea')?.value).toBe('manhã');

    t.gravar.mockImplementation(() => Promise.resolve());
    avisos.lista().at(-1)?.acoes[0].executar();
    await t.estabilizar();
    expect(t.ana().observacao).toBe('manhã');
    expect(t.status()).toBe('Salvo');
  });
});
