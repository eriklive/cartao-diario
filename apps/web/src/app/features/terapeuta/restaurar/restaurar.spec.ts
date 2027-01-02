import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import {
  TEXTO_BACKUP_NAO_ABRIU,
  TEXTO_BACKUP_VERSAO_NOVA,
  TEXTO_NAO_E_BACKUP_TERAPEUTA,
  gerarBackupCifrado,
} from '@cartao/shared/domain';
import type { DocumentoBase } from '@cartao/shared/models';
import { ArquivoParaRestaurar, ITERACOES_MINIMAS_RESTAURACAO } from '../../../core/terapeuta/restauracao';
import { SessaoTerapeuta, type EstadoSessao } from '../../../core/terapeuta/sessao-terapeuta';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { Avisos } from '../../../ui/avisos';
import { RestaurarPagina } from './restaurar';
import { TEXTO_BACKUP_DO_DIARIO, TEXTO_RESTAURADO } from './textos';

const SENHA = 'uma frase bem comprida';
const T = '2026-12-12T15:00:00.000Z';

const perfil: DocumentoBase = {
  id: 'perfil',
  tipo: 'perfil-terapeuta',
  ativadoEm: T,
  ultimaMudancaEm: T,
  recentes: [],
  criadoEm: T,
  atualizadoEm: T,
};
const ID_ANA = '3b241101-e2bb-4255-8caf-4136c566a962';
const paciente: DocumentoBase = {
  id: ID_ANA,
  tipo: 'paciente',
  nome: 'Ana',
  contatos: [],
  criadoEm: T,
  atualizadoEm: T,
};

const gerar = (documentos = [perfil, paciente]) => gerarBackupCifrado(documentos, SENHA, new Date(T), 1000);

async function montar(estado: EstadoSessao, texto: string) {
  const substituirTudo = vi.fn<(d: DocumentoBase[]) => Promise<void>>().mockResolvedValue();
  const restaurarComPinNovo = vi.fn().mockResolvedValue(undefined);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ITERACOES_MINIMAS_RESTAURACAO, useValue: 1000 },
      {
        provide: SessaoTerapeuta,
        useValue: { estado: signal(estado), suporteDisponivel: () => Promise.resolve('ok'), restaurarComPinNovo },
      },
      { provide: TerapeutaStore, useValue: { substituirTudo } },
    ],
  });
  TestBed.inject(ArquivoParaRestaurar).guardar({ nome: 'x.backup', texto });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(RestaurarPagina);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const erro = () => el.querySelector('[role="alert"]')?.textContent?.trim();
  const dialogo = () => el.querySelector('dialog');
  const abrir = async (senha: string) => {
    const campo = el.querySelector<HTMLInputElement>('#senha-do-backup');
    if (!campo) throw new Error('sem o campo de senha');
    campo.value = senha;
    campo.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    el.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(async () => {
      await fixture.whenStable();
      if (!dialogo()?.open && !erro()) throw new Error('ainda abrindo');
    });
  };
  const botaoDoDialogo = async (nome: string) => {
    [...(dialogo()?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.trim() === nome)?.click();
    await fixture.whenStable();
  };
  return { el, erro, dialogo, abrir, botaoDoDialogo, substituirTudo, restaurarComPinNovo, navegar };
}

describe('restaurar o backup do modo', () => {
  beforeAll(() => {
    // O ambiente de teste pode não abrir diálogos.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
  });

  it.each([
    ['{"app":"cartao-diario","schemaVersion":3}', TEXTO_BACKUP_DO_DIARIO],
    ['{"app":"cartao-diario-terapeuta","formato":99}', TEXTO_BACKUP_VERSAO_NOVA],
    ['lixo', TEXTO_NAO_E_BACKUP_TERAPEUTA],
  ])('arquivo %s: só a mensagem, sem pedir senha', async (texto, mensagem) => {
    const t = await montar('desbloqueado', texto);
    expect(t.erro()).toBe(mensagem);
    expect(t.el.querySelector('#senha-do-backup')).toBeNull();
    expect(t.el.querySelector('input[type="file"]')).not.toBeNull();
  });

  it('senha errada: nada muda e a senha continua no campo', async () => {
    const t = await montar('desbloqueado', await gerar());
    await t.abrir('outra senha qualquer');
    expect(t.erro()).toBe(TEXTO_BACKUP_NAO_ABRIU);
    expect(t.el.querySelector<HTMLInputElement>('#senha-do-backup')?.value).toBe('outra senha qualquer');
    expect(t.dialogo()?.open).toBeFalsy();
    expect(t.substituirTudo).not.toHaveBeenCalled();
  });

  it('documento fora do formato conta como arquivo danificado', async () => {
    const t = await montar('desbloqueado', await gerar([perfil, { ...paciente, nome: '' }]));
    await t.abrir(SENHA);
    expect(t.erro()).toBe(TEXTO_NAO_E_BACKUP_TERAPEUTA);
  });

  it('modo aberto: resume, só substitui depois de confirmar e avisa', async () => {
    const t = await montar('desbloqueado', await gerar());
    await t.abrir(SENHA);
    expect(t.dialogo()?.textContent).toContain('Backup de 12/12/2026 · 1 paciente.');
    expect(t.dialogo()?.textContent).toContain('depois de 12/12 se perde');
    await t.botaoDoDialogo('Cancelar');
    expect(t.substituirTudo).not.toHaveBeenCalled();

    await t.abrir(SENHA);
    await t.botaoDoDialogo('Substituir');
    const documentos = t.substituirTudo.mock.calls[0][0];
    expect(documentos.map((d) => d.id)).toEqual(['perfil', ID_ANA]);
    expect(documentos[0]['ultimoBackupEm']).toBe(T);
    expect(t.navegar).toHaveBeenCalledWith('/terapeuta', { replaceUrl: true });
    expect(
      TestBed.inject(Avisos)
        .lista()
        .map((a) => a.texto),
    ).toEqual([TEXTO_RESTAURADO]);
  });

  it.each(['bloqueado', 'inexistente'] as const)('%s: pede um PIN novo antes de gravar', async (estado) => {
    const t = await montar(estado, await gerar());
    await t.abrir(SENHA);
    expect(t.dialogo()?.textContent).toContain(
      estado === 'inexistente' ? 'você vai criar um PIN para este celular' : 'serão trocados pelos do backup',
    );
    await t.botaoDoDialogo(estado === 'inexistente' ? 'Continuar' : 'Substituir');
    expect(t.el.querySelector('h1')?.textContent?.trim()).toBe('Crie um PIN novo');
    expect(t.substituirTudo).not.toHaveBeenCalled();
    expect(t.restaurarComPinNovo).not.toHaveBeenCalled();
  });
});
