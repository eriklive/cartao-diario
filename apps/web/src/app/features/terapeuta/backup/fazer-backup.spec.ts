import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { BackupTerapeuta } from '../../../core/terapeuta/backup-terapeuta';
import { SessaoTerapeuta, type EstadoSessao } from '../../../core/terapeuta/sessao-terapeuta';
import type { ResultadoEnvio } from '../../../core/plataforma/arquivos';
import { Avisos } from '../../../ui/avisos';
import { FazerBackupPagina, TEXTO_SENHAS_DIFERENTES, TEXTO_SENHA_E_PIN } from './fazer-backup';

const SENHA = 'uma frase bem comprida';

async function montar() {
  const sessao = {
    estado: signal<EstadoSessao>('desbloqueado'),
    senhaAbreCofre: vi.fn<(s: string) => Promise<boolean>>().mockResolvedValue(false),
  };
  const backup = {
    fazer: vi.fn<(s: string, desistiu: () => boolean) => Promise<ResultadoEnvio>>().mockResolvedValue('baixado'),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessaoTerapeuta, useValue: sessao },
      { provide: BackupTerapeuta, useValue: backup },
    ],
  });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(FazerBackupPagina);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const escrever = async (id: string, valor: string) => {
    const campo = el.querySelector(`input#${id}`) as HTMLInputElement;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const preencher = async (senha: string, repeticao = senha) => {
    await escrever('senha-backup', senha);
    await escrever('repeticao-backup', repeticao);
  };
  const guardei = async () => {
    el.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
    await fixture.whenStable();
  };
  const botao = () => el.querySelector('.cd-botao--primario') as HTMLButtonElement;
  const gerar = async () => {
    botao().click();
    await fixture.whenStable();
  };
  const dica = () => el.querySelector('#dica-senha')?.textContent?.trim();
  const erros = () => [...el.querySelectorAll('[role="alert"]')].map((e) => e.textContent?.trim());
  const avisos = () =>
    TestBed.inject(Avisos)
      .lista()
      .map((a) => a.texto);
  return { fixture, sessao, backup, navegar, preencher, guardei, botao, gerar, dica, erros, avisos };
}

describe('fazer backup cifrado', () => {
  it('não gera com senha curta, repetição diferente ou sem "Guardei a senha", e diz a razão', async () => {
    const t = await montar();
    await t.guardei();
    await t.preencher('oito car');
    expect(t.dica()).toBe('Faltam 4 caracteres');
    expect(t.botao().disabled).toBe(true);

    await t.preencher(SENHA, 'outra coisa bem comprida');
    expect(t.dica()).toBe('Tamanho bom.');
    expect(t.erros()).toEqual([TEXTO_SENHAS_DIFERENTES]);
    expect(t.botao().disabled).toBe(true);

    await t.preencher(SENHA);
    await t.guardei();
    expect(t.botao().disabled).toBe(true);
    expect(t.backup.fazer).not.toHaveBeenCalled();
  });

  it('senha igual ao PIN é recusada', async () => {
    const t = await montar();
    t.sessao.senhaAbreCofre.mockResolvedValue(true);
    await t.preencher('482915730264');
    await t.guardei();
    await t.gerar();
    expect(t.erros()).toEqual([TEXTO_SENHA_E_PIN]);
    expect(t.backup.fazer).not.toHaveBeenCalled();
  });

  it('tela que saiu (cancelar ou bloqueio) durante a conferência do PIN não gera nada', async () => {
    const t = await montar();
    let responder: (ehPin: boolean) => void = () => undefined;
    t.sessao.senhaAbreCofre.mockReturnValue(new Promise((r) => (responder = r)));
    await t.preencher('482915730264');
    await t.guardei();
    t.botao().click();
    t.fixture.destroy();
    responder(false);
    await new Promise((r) => setTimeout(r));
    expect(t.backup.fazer).not.toHaveBeenCalled();
    expect(t.avisos()).toEqual([]);
  });

  it('gera, avisa e volta; cancelando o compartilhar, fica sem erro', async () => {
    const t = await montar();
    await t.preencher(SENHA);
    await t.guardei();
    t.backup.fazer.mockResolvedValueOnce('cancelado');
    await t.gerar();
    expect(t.avisos()).toEqual([]);
    expect(t.navegar).not.toHaveBeenCalled();
    expect(t.botao().disabled).toBe(false);

    await t.gerar();
    expect(t.backup.fazer).toHaveBeenLastCalledWith(SENHA, expect.any(Function));
    expect(t.avisos()).toEqual(['Backup salvo em Downloads.']);
    expect(t.navegar).toHaveBeenCalledWith('/terapeuta/ajustes/backup', { replaceUrl: true });
  });
});
