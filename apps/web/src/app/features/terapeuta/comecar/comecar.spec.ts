import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { TEXTO_PIN_OBVIO } from '@cartao/shared/domain';
import { ErroDeValidacao } from '../../../core/dados/cartao-store';
import { BloqueioAutomatico } from '../../../core/terapeuta/bloqueio-automatico';
import { ModoJaExiste } from '../../../core/terapeuta/cofre-terapeuta';
import { PacientesStore } from '../../../core/terapeuta/pacientes';
import { SessaoTerapeuta, type Suporte } from '../../../core/terapeuta/sessao-terapeuta';
import { TEXTOS_SEM_SUPORTE, TEXTO_PINS_DIFERENTES } from '../criar-pin/criar-pin';
import { ComecarPagina } from './comecar';

async function montar(suporte: Suporte = 'ok', de?: string) {
  const criar = vi.fn<(pin: string) => Promise<void>>().mockResolvedValue();
  const definirNome = vi.fn<(nome: string) => Promise<void>>().mockResolvedValue();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(de ? { de } : {}) } } },
      {
        provide: SessaoTerapeuta,
        useValue: { criar, estado: signal('desbloqueado'), suporteDisponivel: () => Promise.resolve(suporte) },
      },
      { provide: PacientesStore, useValue: { definirNome } },
      { provide: BloqueioAutomatico, useValue: { iniciar: vi.fn(), parar: vi.fn() } },
    ],
  });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ComecarPagina);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const botao = (nome: string) => {
    const b = [...el.querySelectorAll('button')].find(
      (x) => (x.getAttribute('aria-label') ?? x.textContent?.trim()) === nome,
    );
    if (!b) throw new Error(`Sem o botão ${nome}`);
    return b;
  };
  const tocar = async (nome: string) => {
    botao(nome).click();
    await fixture.whenStable();
  };
  const digitar = async (pin: string) => {
    for (const d of pin) await tocar(d);
  };
  const entendi = async () => {
    el.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
    await fixture.whenStable();
  };
  const titulo = () => el.querySelector('h1')?.textContent?.trim();
  const erro = () => el.querySelector('[role="alert"]')?.textContent?.trim();
  const campo = () => el.querySelector<HTMLInputElement>('input[name="pin"]');
  const comecarNoPin = () => tocar('Continuar e criar PIN');
  return {
    el,
    criar,
    definirNome,
    comecarNoPin,
    fixture,
    navegar,
    botao,
    tocar,
    digitar,
    entendi,
    titulo,
    erro,
    campo,
  };
}

describe('criar o PIN do modo terapeuta', () => {
  it('"Continuar" só com 6 números; PIN fácil mostra o erro, limpa e foca o campo', async () => {
    const t = await montar();
    await t.comecarNoPin();
    expect(t.titulo()).toBe('Crie um PIN');
    await t.digitar('48291');
    expect(t.botao('Continuar').disabled).toBe(true);
    await t.tocar('Apagar último número');
    await t.tocar('Apagar último número');
    await t.tocar('Apagar último número');
    await t.tocar('Apagar último número');
    await t.tocar('Apagar último número');
    await t.digitar('123456');
    await t.tocar('Continuar');
    expect(t.erro()).toBe(TEXTO_PIN_OBVIO);
    expect(t.campo()?.value).toBe('');
    expect(document.activeElement).toBe(t.campo());
    await t.digitar('4');
    expect(t.erro()).toBeUndefined();
  });

  it('confirmação exige "Entendi"; PINs diferentes voltam ao começo sem gravar nada', async () => {
    const t = await montar();
    await t.comecarNoPin();
    await t.digitar('482915');
    await t.tocar('Continuar');
    expect(t.titulo()).toBe('Digite o PIN de novo');
    expect(t.el.textContent).toContain('ninguém consegue recuperar, nem nós');
    await t.digitar('482916');
    expect(t.botao('Criar PIN').disabled).toBe(true);
    await t.entendi();
    await t.tocar('Criar PIN');
    expect(t.titulo()).toBe('Crie um PIN');
    expect(t.erro()).toBe(TEXTO_PINS_DIFERENTES);
    expect(t.campo()?.value).toBe('');
    expect(t.criar).not.toHaveBeenCalled();

    await t.digitar('482915');
    await t.tocar('Continuar');
    expect(t.el.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(true);
    await t.digitar('482915');
    await t.tocar('Criar PIN');
    expect(t.criar).toHaveBeenCalledExactlyOnceWith('482915');
    expect(t.titulo()).toBe('PIN criado. Como quer ser chamado(a)?');
  });

  it('voltar do passo 2b volta a 2a com o campo vazio; falha ao criar mostra a mensagem', async () => {
    const t = await montar();
    await t.comecarNoPin();
    await t.digitar('482915');
    await t.tocar('Continuar');
    await t.digitar('48');
    await t.tocar('Voltar');
    expect(t.titulo()).toBe('Crie um PIN');
    expect(t.campo()?.value).toBe('');

    t.criar.mockRejectedValueOnce(new ErroDeValidacao('Não deu para salvar neste celular.'));
    await t.digitar('482915');
    await t.tocar('Continuar');
    await t.digitar('482915');
    await t.entendi();
    await t.tocar('Criar PIN');
    expect(t.erro()).toBe('Não deu para salvar neste celular.');
    expect(t.navegar).not.toHaveBeenCalled();
    expect(t.botao('Criar PIN').disabled).toBe(false);
  });

  it('modo criado em outra aba: leva à tela do PIN', async () => {
    const t = await montar();
    await t.comecarNoPin();
    t.criar.mockRejectedValueOnce(new ModoJaExiste());
    await t.digitar('482915');
    await t.tocar('Continuar');
    await t.digitar('482915');
    await t.entendi();
    await t.tocar('Criar PIN');
    expect(t.navegar).toHaveBeenCalledWith('/terapeuta/desbloquear', { replaceUrl: true });
  });

  it.each(['sem-protecao', 'sem-armazenamento'] as const)('%s: só a mensagem, sem teclado', async (suporte) => {
    const t = await montar(suporte);
    await t.comecarNoPin();
    expect(t.erro()).toBe(TEXTOS_SEM_SUPORTE[suporte]);
    expect(t.campo()).toBeNull();
    expect(t.el.querySelector('.cd-rodape')).toBeNull();
  });
});

describe('passos da ativação', () => {
  async function ateONome() {
    const t = await montar();
    await t.comecarNoPin();
    await t.digitar('482915');
    await t.tocar('Continuar');
    await t.digitar('482915');
    await t.entendi();
    await t.tocar('Criar PIN');
    return t;
  }

  it('começa no "Sobre", sem nada gravado; voltar do PIN volta a ele', async () => {
    const t = await montar();
    expect(t.titulo()).toBe('Organize seus pacientes, só neste aparelho');
    await t.comecarNoPin();
    expect(t.titulo()).toBe('Crie um PIN');
    await t.tocar('Voltar');
    expect(t.titulo()).toBe('Organize seus pacientes, só neste aparelho');
    expect(t.criar).not.toHaveBeenCalled();
  });

  it.each([
    ['boas-vindas', '/boas-vindas'],
    ['ajustes', '/ajustes'],
    ['recomecar', '/hoje'],
    ['https://exemplo.com', '/hoje'],
  ])('"Agora não" vindo de %s volta para %s', async (de, destino) => {
    const t = await montar('ok', de);
    await t.tocar('Agora não');
    expect(t.navegar).toHaveBeenCalledWith(destino, { replaceUrl: true });
  });

  it('"Começar" grava o nome; "Pular" não grava; os dois vão para o Início', async () => {
    let t = await ateONome();
    const campo = t.el.querySelector<HTMLInputElement>('input[type="text"]');
    if (!campo) throw new Error('sem o campo');
    campo.value = 'Fernanda';
    campo.dispatchEvent(new Event('input'));
    await t.fixture.whenStable();
    await t.tocar('Começar');
    expect(t.definirNome).toHaveBeenCalledExactlyOnceWith('Fernanda');
    expect(t.navegar).toHaveBeenCalledWith('/terapeuta', { replaceUrl: true });

    t = await ateONome();
    await t.tocar('Pular');
    expect(t.definirNome).not.toHaveBeenCalled();
    expect(t.navegar).toHaveBeenCalledWith('/terapeuta', { replaceUrl: true });
  });
});
