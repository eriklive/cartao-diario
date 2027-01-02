import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TEXTO_PIN_OBVIO, registrarErro } from '@cartao/shared/domain';
import type { Tentativas } from '@cartao/shared/models';
import { ErroDeValidacao } from '../../../core/dados/cartao-store';
import { SessaoTerapeuta, type ResultadoPin } from '../../../core/terapeuta/sessao-terapeuta';
import { Avisos } from '../../../ui/avisos';
import { TEXTO_PINS_DIFERENTES } from '../criar-pin/criar-pin';
import { TEXTO_PIN_IGUAL, TEXTO_PIN_TROCADO, TrocarPinPagina } from './trocar-pin';

const ATUAL = '482915';
const NOVO = '730264';

async function montar(tentativas: Tentativas = { erros: 0 }) {
  const sessao = {
    tentativas: vi.fn(() => Promise.resolve(tentativas)),
    conferirPin: vi.fn<(pin: string) => Promise<ResultadoPin>>().mockResolvedValue({ ok: true }),
    trocarPin: vi.fn<(a: string, n: string) => Promise<ResultadoPin>>().mockResolvedValue({ ok: true }),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: SessaoTerapeuta, useValue: sessao }],
  });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(TrocarPinPagina);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const campo = () => el.querySelector('input') as HTMLInputElement;
  const botao = () => el.querySelector('.cd-botao--primario') as HTMLButtonElement;
  const enviar = async (pin: string) => {
    campo().value = pin;
    campo().dispatchEvent(new Event('input'));
    await fixture.whenStable();
    botao().click();
    await fixture.whenStable();
  };
  const passo = () => el.querySelector('.cd-subtitulo')?.textContent?.trim();
  const erro = () => el.querySelector('cd-teclado-pin [role="alert"]')?.textContent?.trim();
  return { fixture, el, sessao, navegar, campo, botao, enviar, passo, erro };
}

describe('trocar o PIN', () => {
  it('atual, novo e de novo; troca e volta aos Ajustes', async () => {
    const t = await montar();
    expect(t.passo()).toBe('Passo 1 de 3');
    await t.enviar(ATUAL);
    expect(t.sessao.conferirPin).toHaveBeenCalledWith(ATUAL);
    expect(t.passo()).toBe('Passo 2 de 3');
    expect(document.activeElement).toBe(t.el.querySelector('h1'));
    await t.enviar(NOVO);
    expect(t.passo()).toBe('Passo 3 de 3');
    expect(t.el.textContent).toContain('Trocar o PIN não muda essas senhas.');
    await t.enviar(NOVO);
    expect(t.sessao.trocarPin).toHaveBeenCalledWith(ATUAL, NOVO);
    expect(
      TestBed.inject(Avisos)
        .lista()
        .map((a) => a.texto),
    ).toContain(TEXTO_PIN_TROCADO);
    expect(t.navegar).toHaveBeenCalledWith('/terapeuta/ajustes', { replaceUrl: true });
  });

  it('PIN atual errado não avança e conta no contador da sessão; no 5º, pausa', async () => {
    const t = await montar();
    let tentativas: Tentativas = { erros: 0 };
    t.sessao.conferirPin.mockImplementation(() => {
      tentativas = registrarErro(tentativas, new Date());
      return Promise.resolve({ ok: false, motivo: 'pin', tentativas });
    });
    await t.enviar('000001');
    expect(t.passo()).toBe('Passo 1 de 3');
    expect(t.erro()).toBe('PIN incorreto. Mais 4 tentativas antes de uma pausa de 30 segundos.');
    for (let i = 0; i < 4; i++) await t.enviar('000001');
    expect(t.el.querySelector('.relogio')?.textContent?.trim()).toBe('0:30');
    expect(t.campo().disabled).toBe(true);
  });

  it('abre em pausa se já havia pausa', async () => {
    let tentativas: Tentativas = { erros: 0 };
    for (let i = 0; i < 5; i++) tentativas = registrarErro(tentativas, new Date());
    const t = await montar(tentativas);
    expect(t.el.querySelector('.pausa')).not.toBeNull();
  });

  it('recusa PIN novo fácil ou igual ao atual', async () => {
    const t = await montar();
    await t.enviar(ATUAL);
    await t.enviar('123456');
    expect(t.erro()).toBe(TEXTO_PIN_OBVIO);
    await t.enviar(ATUAL);
    expect(t.erro()).toBe(TEXTO_PIN_IGUAL);
    expect(t.passo()).toBe('Passo 2 de 3');
    expect(t.sessao.trocarPin).not.toHaveBeenCalled();
  });

  it('confirmação diferente volta ao passo 2; falha ao gravar mantém o PIN antigo', async () => {
    const t = await montar();
    await t.enviar(ATUAL);
    await t.enviar(NOVO);
    await t.enviar('730265');
    expect(t.passo()).toBe('Passo 2 de 3');
    expect(t.erro()).toBe(TEXTO_PINS_DIFERENTES);
    expect(t.sessao.trocarPin).not.toHaveBeenCalled();

    const falha = 'Não deu para trocar o PIN. O PIN antigo continua valendo.';
    t.sessao.trocarPin.mockRejectedValueOnce(new ErroDeValidacao(falha));
    await t.enviar(NOVO);
    await t.enviar(NOVO);
    expect(t.erro()).toBe(falha);
    expect(t.navegar).not.toHaveBeenCalled();
  });
});
