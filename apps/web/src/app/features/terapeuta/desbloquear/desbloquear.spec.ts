import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { registrarErro } from '@cartao/shared/domain';
import type { Tentativas } from '@cartao/shared/models';
import { CartaoStore } from '../../../core/dados/cartao-store';
import { Relogio } from '../../../core/relogio';
import { SessaoTerapeuta, type EstadoSessao, type ResultadoPin } from '../../../core/terapeuta/sessao-terapeuta';
import { DesbloquearPagina, TEXTO_FIM_DA_PAUSA } from './desbloquear';

const AGORA = new Date('2026-10-18T21:00:00.000Z').getTime();

function comErros(erros: number): Tentativas {
  let t: Tentativas = { erros: 0 };
  for (let i = 0; i < erros; i++) t = registrarErro(t, new Date(AGORA));
  return t;
}

async function montar({ inicial = { erros: 0 } as Tentativas, diario = true } = {}) {
  const relogio = { momento: AGORA, agora: () => new Date(relogio.momento) };
  const sessao = {
    estado: signal<EstadoSessao>('bloqueado'),
    tentativas: vi.fn(() => Promise.resolve(inicial)),
    desbloquear: vi.fn<(pin: string) => Promise<ResultadoPin>>(),
    bloquear: vi.fn(),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessaoTerapeuta, useValue: sessao },
      { provide: CartaoStore, useValue: { configurado: signal(diario) } },
      { provide: Relogio, useValue: relogio },
    ],
  });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(DesbloquearPagina);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const campo = () => el.querySelector('input') as HTMLInputElement;
  const enviar = async (pin = '482915') => {
    campo().value = pin;
    campo().dispatchEvent(new Event('input'));
    await fixture.whenStable();
    botao().click();
    await fixture.whenStable();
  };
  const botao = () => el.querySelector('.cd-botao--primario') as HTMLButtonElement;
  const passar = async (ms: number) => {
    relogio.momento += ms;
    vi.advanceTimersByTime(1000);
    await fixture.whenStable();
  };
  const erro = () => el.querySelector('cd-teclado-pin [role="alert"]')?.textContent?.trim();
  const pausa = () => el.querySelector<HTMLElement>('.pausa');
  const relogioVisual = () => el.querySelector('.relogio')?.textContent?.trim();
  const anuncio = () => pausa()?.querySelector('[role="alert"]')?.textContent?.trim();
  return { fixture, el, sessao, navegar, campo, botao, enviar, passar, erro, pausa, relogioVisual, anuncio };
}

beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }));
afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

describe('tela do PIN', () => {
  it('do 1º ao 4º erro diz quantas tentativas faltam', async () => {
    const t = await montar();
    t.sessao.desbloquear.mockResolvedValueOnce({ ok: false, motivo: 'pin', tentativas: comErros(1) });
    await t.enviar();
    expect(t.erro()).toBe('PIN incorreto. Mais 4 tentativas antes de uma pausa de 30 segundos.');
    t.sessao.desbloquear.mockResolvedValueOnce({ ok: false, motivo: 'pin', tentativas: comErros(4) });
    await t.enviar();
    expect(t.erro()).toBe('PIN incorreto. Mais 1 tentativa antes de uma pausa de 30 segundos.');
    expect(t.campo().value).toBe('');
    expect(t.pausa()).toBeNull();
  });

  it('no 5º erro entra em pausa: tudo desabilitado, relógio, foco no aviso; no fim volta ao campo', async () => {
    const t = await montar();
    t.sessao.desbloquear.mockResolvedValueOnce({ ok: false, motivo: 'pin', tentativas: comErros(5) });
    await t.enviar();
    expect(t.erro()).toBe('PIN incorreto.');
    expect(t.relogioVisual()).toBe('0:30');
    expect(t.anuncio()).toBe('Muitas tentativas seguidas. Você pode tentar de novo em 0:30. Nada foi apagado.');
    expect(document.activeElement).toBe(t.pausa());
    expect(t.campo().disabled).toBe(true);
    expect(t.botao().disabled).toBe(true);
    expect([...t.el.querySelectorAll<HTMLButtonElement>('.teclado button')].every((b) => b.disabled)).toBe(true);

    await t.passar(2000);
    expect(t.relogioVisual()).toBe('0:28');
    // O relógio visual anda; o texto do leitor de tela não muda a cada segundo.
    expect(t.anuncio()).toContain('em 0:30');

    await t.passar(28_000);
    expect(t.pausa()).toBeNull();
    expect(t.el.textContent).toContain(TEXTO_FIM_DA_PAUSA);
    expect(t.campo().disabled).toBe(false);
    expect(document.activeElement).toBe(t.campo());
  });

  it('abre já em pausa depois de recarregar, e o texto acessível acompanha os minutos', async () => {
    const t = await montar({ inicial: comErros(7) });
    expect(t.relogioVisual()).toBe('5 min');
    expect(t.campo().disabled).toBe(true);
    await t.passar(10_000);
    expect(t.relogioVisual()).toBe('4 min 50 s');
    await t.passar(55_000);
    expect(t.anuncio()).toContain('em 3 min 55 s');
  });

  it('o CVV e "Ir para meu diário" funcionam na pausa; sem diário, só o CVV', async () => {
    const t = await montar({ inicial: comErros(5) });
    expect(t.el.querySelector('a[href="tel:188"]')).not.toBeNull();
    const diario = [...t.el.querySelectorAll('a')].find((a) => a.textContent?.includes('Ir para meu diário'));
    expect(diario?.getAttribute('href')).toBe('/hoje');
    diario?.click();
    expect(t.sessao.bloquear).toHaveBeenCalledWith('diario');

    const semDiario = await montar({ inicial: comErros(5), diario: false });
    expect(semDiario.el.textContent).not.toContain('Ir para meu diário');
    expect(semDiario.el.querySelector('a[href="tel:188"]')).not.toBeNull();
  });

  it('sair do app durante "Abrindo…" descarta a tentativa', async () => {
    const t = await montar();
    let terminar: (r: ResultadoPin) => void = () => undefined;
    t.sessao.desbloquear.mockReturnValueOnce(new Promise((r) => (terminar = r)));
    await t.enviar();
    expect(t.botao().textContent?.trim()).toBe('Abrindo…');
    const visibilidade = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(t.sessao.bloquear).toHaveBeenCalledWith('ausencia');
    terminar({ ok: false, motivo: 'cancelado' });
    await vi.waitFor(async () => {
      await t.fixture.whenStable();
      expect(t.botao().textContent?.trim()).toBe('Desbloquear');
    });
    expect(t.erro()).toBeUndefined();
    expect(t.navegar).not.toHaveBeenCalled();
    visibilidade.mockRestore();
  });

  it('sair da tela durante "Abrindo…" (voltar) descarta a tentativa', async () => {
    const t = await montar();
    t.sessao.desbloquear.mockReturnValueOnce(new Promise(() => undefined));
    await t.enviar();
    t.fixture.destroy();
    expect(t.sessao.bloquear).toHaveBeenCalledWith('ausencia');
  });
});
