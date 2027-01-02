import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { DocumentoBase } from '@cartao/shared/models';
import { confirmarSaida } from '../../../core/guardas';
import { PacientesStore } from '../../../core/terapeuta/pacientes';
import { SessaoTerapeuta, type EstadoSessao } from '../../../core/terapeuta/sessao-terapeuta';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { Avisos } from '../../../ui/avisos';
import { NovoPacientePagina } from './novo';
import { TEXTO_FALHA_FICHA } from './textos';

const T = '2026-10-01T12:00:00.000Z';
const PERFIL = {
  id: 'perfil',
  tipo: 'perfil-terapeuta',
  ativadoEm: T,
  ultimaMudancaEm: T,
  recentes: [],
  criadoEm: T,
  atualizadoEm: T,
} as DocumentoBase;

async function montar(documentos: DocumentoBase[] = [PERFIL]) {
  const estado = signal<EstadoSessao>('desbloqueado');
  const gravar = vi.fn((_salvar: DocumentoBase[], _remover: string[]) => Promise.resolve());
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'terapeuta/pacientes/novo', component: NovoPacientePagina, canDeactivate: [confirmarSaida] },
        { path: '**', children: [] },
      ]),
      { provide: SessaoTerapeuta, useValue: { estado } },
    ],
  });
  TestBed.inject(TerapeutaStore).abrir(documentos, gravar);
  const harness = await RouterTestingHarness.create('/terapeuta/pacientes/novo');
  const tela = harness.routeNativeElement as HTMLElement;
  const estabilizar = async () => {
    // Sem `whenStable`: uma navegação parada na pergunta nunca estabiliza.
    await new Promise((ok) => setTimeout(ok));
    harness.fixture.detectChanges();
  };
  const digitar = async (seletor: string, texto: string) => {
    const campo = tela.querySelector<HTMLInputElement>(seletor) as HTMLInputElement;
    campo.value = texto;
    campo.dispatchEvent(new Event('input'));
    await estabilizar();
  };
  const botao = (texto: string) =>
    [...tela.querySelectorAll('button')].find((b) => b.textContent?.trim() === texto) as HTMLButtonElement;
  const clicar = async (texto: string) => {
    botao(texto).click();
    await estabilizar();
  };
  return {
    tela,
    estado,
    gravar,
    estabilizar,
    digitar,
    clicar,
    botao,
    router: TestBed.inject(Router),
    pacientes: TestBed.inject(PacientesStore),
  };
}

describe('NovoPacientePagina', () => {
  // jsdom não implementa o <dialog>.
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
  });

  it('sem nome, mostra o erro e foca o campo', async () => {
    const t = await montar();
    await t.clicar('Salvar paciente');
    const nome = t.tela.querySelector('#paciente-nome') as HTMLElement;
    expect(t.tela.textContent).toContain('Escreva um nome ou apelido.');
    expect(nome.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(nome);
    expect(t.gravar).not.toHaveBeenCalled();
  });

  it('até 3 contatos; telefone curto não salva', async () => {
    const t = await montar();
    await t.digitar('#paciente-nome', 'Ana');
    for (let i = 0; i < 3; i++) await t.clicar('Adicionar contato');
    expect(t.botao('Adicionar contato')).toBeUndefined();
    expect(t.tela.textContent).toContain('Limite de 3 contatos por paciente.');
    await t.digitar('input[type=tel]', '1234567');
    await t.clicar('Salvar paciente');
    expect(t.tela.textContent).toContain('Confira o telefone');
    expect(t.pacientes.pacientes()).toEqual([]);
  });

  it('guarda o rascunho enquanto digita, volta com ele e o apaga ao salvar', async () => {
    const t = await montar();
    await t.digitar('#paciente-nome', 'Ana');
    expect(t.pacientes.rascunho()?.nome).toBe('Ana');
    await t.clicar('Salvar paciente');
    expect(t.pacientes.pacientes().map((p) => p.nome)).toEqual(['Ana']);
    expect(t.pacientes.rascunho()).toBeUndefined();
    expect(TestBed.inject(Avisos).lista().at(-1)?.texto).toBe('Ficha de Ana criada.');
    expect(t.router.url).toBe(`/terapeuta/pacientes/${t.pacientes.pacientes()[0].id}`);
  });

  it('abre com o rascunho que ficou', async () => {
    const rascunho = { ...PERFIL, id: 'novo-paciente', tipo: 'rascunho', nome: 'Bia', inicioEm: '' };
    const t = await montar([PERFIL, { ...rascunho, observacao: 'nota', contatos: [] } as DocumentoBase]);
    expect((t.tela.querySelector('#paciente-nome') as HTMLInputElement).value).toBe('Bia');
    expect((t.tela.querySelector('textarea') as HTMLTextAreaElement).value).toBe('nota');
  });

  it('ao sair com algo digitado, pergunta; descartar apaga o rascunho', async () => {
    const t = await montar();
    await t.digitar('#paciente-nome', 'Ana');
    const primeira = t.router.navigateByUrl('/terapeuta/pacientes');
    await t.estabilizar();
    expect(t.tela.querySelector('dialog')?.open).toBe(true);
    await t.clicar('Continuar cadastro');
    expect(await primeira).toBe(false);

    const segunda = t.router.navigateByUrl('/terapeuta/pacientes');
    await t.estabilizar();
    await t.clicar('Descartar');
    expect(await segunda).toBe(true);
    expect(t.pacientes.rascunho()).toBeUndefined();
  });

  it('bloqueado, sai sem perguntar', async () => {
    const t = await montar();
    await t.digitar('#paciente-nome', 'Ana');
    t.estado.set('bloqueado');
    expect(await t.router.navigateByUrl('/terapeuta/desbloquear')).toBe(true);
  });

  it('falha ao gravar: alerta com "Tentar de novo" e o texto continua', async () => {
    const t = await montar();
    t.gravar.mockImplementation(() => Promise.reject(new Error('cheio')));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await t.digitar('#paciente-nome', 'Ana');
    await t.clicar('Salvar paciente');
    const avisos = TestBed.inject(Avisos);
    expect(avisos.lista().at(-1)?.texto).toBe(TEXTO_FALHA_FICHA);
    expect((t.tela.querySelector('#paciente-nome') as HTMLInputElement).value).toBe('Ana');

    t.gravar.mockImplementation(() => Promise.resolve());
    avisos.lista().at(-1)?.acoes[0].executar();
    await t.estabilizar();
    expect(t.pacientes.pacientes()).toHaveLength(1);
    expect(avisos.lista().some((a) => a.texto === TEXTO_FALHA_FICHA)).toBe(false);
  });
});
