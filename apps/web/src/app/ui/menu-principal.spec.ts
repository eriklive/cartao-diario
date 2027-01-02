import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Cabecalho } from './cabecalho';
import { DESTINOS_MENU, DESTINOS_TERAPEUTA, destinoAtual } from './menu-principal';

// jsdom não implementa showModal/close do <dialog>.
const proto = HTMLDialogElement.prototype as HTMLDialogElement & Record<string, unknown>;
proto.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
proto.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open');
};

describe('destinoAtual', () => {
  const rotulo = (url: string) => destinoAtual(url)?.rotulo;

  it('casa cada tela principal com o seu destino', () => {
    expect(rotulo('/hoje')).toBe('Início');
    expect(rotulo('/semana')).toBe('Semana');
    expect(rotulo('/historico')).toBe('Histórico');
    expect(rotulo('/habilidades')).toBe('Guia de habilidades');
    expect(rotulo('/exportar')).toBe('Exportar');
    expect(rotulo('/ajustes')).toBe('Ajustes');
  });

  it('a Semana de uma data também é a Semana', () => {
    expect(rotulo('/semana/2026-10-12')).toBe('Semana');
    expect(rotulo('/semanas')).toBeUndefined();
  });

  it('ignora query e fragmento', () => {
    expect(rotulo('/historico?x=1')).toBe('Histórico');
    expect(rotulo('/hoje#a')).toBe('Início');
  });

  it('telas internas não têm destino', () => {
    expect(destinoAtual('/ajustes/comportamentos')).toBeUndefined();
    expect(destinoAtual('/dia/2026-10-12')).toBeUndefined();
    expect(destinoAtual('/hoje/outra')).toBeUndefined();
  });
});

describe('destinoAtual no modo terapeuta', () => {
  it('casa com os destinos passados, não com os do diário', () => {
    expect(destinoAtual('/terapeuta', DESTINOS_TERAPEUTA)?.rotulo).toBe('Início');
    expect(destinoAtual('/terapeuta/ajustes', DESTINOS_TERAPEUTA)?.rotulo).toBe('Ajustes');
    expect(destinoAtual('/terapeuta/pacientes', DESTINOS_TERAPEUTA)?.rotulo).toBe('Pacientes');
    expect(destinoAtual('/hoje', DESTINOS_TERAPEUTA)).toBeUndefined();
  });
});

describe('DESTINOS_MENU', () => {
  it('tem os 6 destinos na ordem combinada', () => {
    expect(DESTINOS_MENU.map((d) => [d.rotulo, d.rota])).toEqual([
      ['Início', '/hoje'],
      ['Semana', '/semana'],
      ['Histórico', '/historico'],
      ['Guia de habilidades', '/habilidades'],
      ['Exportar', '/exportar'],
      ['Ajustes', '/ajustes'],
    ]);
  });
});

@Component({
  selector: 'cd-tela-teste',
  imports: [Cabecalho],
  template: `<main><cd-cabecalho [titulo]="titulo()" [menu]="menu()" /></main>`,
})
class TelaTeste {
  readonly titulo = input('Exportar');
  readonly menu = input(true);
}

@Component({
  selector: 'cd-tela-interna',
  imports: [Cabecalho],
  template: `<main><cd-cabecalho titulo="Meus comportamentos" voltarPara="/ajustes" /></main>`,
})
class TelaInterna {}

@Component({
  selector: 'cd-tela-terapeuta',
  imports: [Cabecalho],
  template: `<main>
    <cd-cabecalho titulo="Olá" selo="Modo terapeuta" [menu]="true" [destinosMenu]="destinos">
      <button cdAcoes type="button" class="cd-botao-icone" aria-label="Bloquear agora">x</button>
    </cd-cabecalho>
  </main>`,
})
class TelaTerapeuta {
  protected readonly destinos = DESTINOS_TERAPEUTA;
}

async function montar(url = '/exportar') {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'exportar', component: TelaTeste },
        { path: 'hoje', component: TelaTeste, data: {} },
        { path: 'ajustes/comportamentos', component: TelaInterna },
        { path: 'terapeuta', component: TelaTerapeuta },
        { path: '**', component: TelaTeste },
      ]),
    ],
  });
  const harness = await RouterTestingHarness.create(url);
  const el = harness.routeNativeElement as HTMLElement;
  const router = TestBed.inject(Router);
  const botao = () => document.querySelector<HTMLButtonElement>('button[aria-label="Abrir menu"]');
  const dialogo = () => document.querySelector('dialog') as HTMLDialogElement;
  const link = (rotulo: string) =>
    [...document.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Navegação principal"] a')].find(
      (a) => a.textContent?.trim() === rotulo,
    ) as HTMLAnchorElement;
  return { harness, el, router, botao, dialogo, link };
}

describe('cd-menu-principal', () => {
  afterEach(() => vi.restoreAllMocks());

  it('no modo terapeuta, lista os destinos do modo e o menu vem depois das ações', async () => {
    const { harness, botao, link } = await montar('/terapeuta');
    const focaveis = [...document.querySelectorAll('header button, header a')]
      .filter((b) => !b.closest('dialog'))
      .map((b) => b.getAttribute('aria-label'));
    expect(focaveis).toEqual(['Bloquear agora', 'Abrir menu']);
    botao()?.click();
    await harness.fixture.whenStable();
    const rotulos = [...document.querySelectorAll('nav[aria-label="Navegação principal"] a')].map((a) =>
      a.textContent?.trim(),
    );
    expect(rotulos).toEqual(['Início', 'Pacientes', 'Ajustes']);
    expect(link('Início').getAttribute('aria-current')).toBe('page');
    expect(link('Ajustes').getAttribute('href')).toBe('/terapeuta/ajustes');
  });

  it('aria-expanded acompanha a folha e o toque duplo abre uma só', async () => {
    const { harness, botao, dialogo } = await montar();
    const push = vi.spyOn(history, 'pushState');
    expect(botao()?.getAttribute('aria-expanded')).toBe('false');
    expect(botao()?.getAttribute('aria-haspopup')).toBe('dialog');

    botao()?.click();
    botao()?.click();
    await harness.fixture.whenStable();

    expect(botao()?.getAttribute('aria-expanded')).toBe('true');
    expect(dialogo().open).toBe(true);
    expect(push).toHaveBeenCalledTimes(1);

    (document.querySelector('button[aria-label="Fechar menu"]') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    expect(botao()?.getAttribute('aria-expanded')).toBe('false');
    expect(dialogo().open).toBe(false);
  });

  it('ao abrir, o foco vai para o título "Menu"', async () => {
    const { harness, botao } = await montar();
    botao()?.focus();
    botao()?.click();
    await harness.fixture.whenStable();

    expect(document.activeElement?.tagName).toBe('H2');
    expect(document.activeElement?.textContent?.trim()).toBe('Menu');
    expect(document.querySelector('dialog h2')?.hasAttribute('autofocus')).toBe(false);
  });

  it('lista os destinos na ordem e marca a tela atual', async () => {
    const { harness, botao, link } = await montar();
    botao()?.click();
    await harness.fixture.whenStable();

    const rotulos = [...document.querySelectorAll('nav[aria-label="Navegação principal"] a')].map((a) =>
      a.textContent?.trim(),
    );
    expect(rotulos).toEqual(['Início', 'Semana', 'Histórico', 'Guia de habilidades', 'Exportar', 'Ajustes']);
    expect(link('Exportar').getAttribute('aria-current')).toBe('page');
    expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(link('Início').getAttribute('href')).toBe('/hoje');
    expect(document.querySelector('dialog')?.getAttribute('aria-labelledby')).toBe(
      document.querySelector('dialog h2')?.id,
    );
  });

  it('tocar na tela atual fecha sem chamar o Router', async () => {
    const { harness, botao, dialogo, link, router } = await montar();
    botao()?.click();
    await harness.fixture.whenStable();
    const navegar = vi.spyOn(router, 'navigateByUrl');
    const navegar2 = vi.spyOn(router, 'navigate');

    link('Exportar').click();
    await harness.fixture.whenStable();

    expect(navegar).not.toHaveBeenCalled();
    expect(navegar2).not.toHaveBeenCalled();
    expect(dialogo().open).toBe(false);
    expect(botao()?.getAttribute('aria-expanded')).toBe('false');
  });

  it('tocar em outra tela navega com replaceUrl, sem fechar a folha antes', async () => {
    const { harness, botao, link, router, dialogo } = await montar();
    botao()?.click();
    await harness.fixture.whenStable();
    const back = vi.spyOn(history, 'back');
    const navegar = vi.spyOn(router, 'navigateByUrl');

    const clique = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    link('Início').dispatchEvent(clique);

    expect(clique.defaultPrevented).toBe(true);
    expect(navegar).toHaveBeenCalledWith('/hoje', { replaceUrl: true });
    expect(dialogo().open).toBe(true);
    await harness.fixture.whenStable();
    expect(router.url).toBe('/hoje');
    expect(back).not.toHaveBeenCalled();
  });

  it('depois de navegar pelo menu, o foco vai para o h1 da tela nova', async () => {
    const { harness, botao, link } = await montar();
    botao()?.click();
    await harness.fixture.whenStable();

    link('Início').click();
    await harness.fixture.whenStable();
    await new Promise((r) => setTimeout(r));

    expect(document.activeElement?.tagName).toBe('H1');
    expect(document.activeElement?.textContent?.trim()).toBe('Exportar');
  });
});

describe('cd-cabecalho', () => {
  it('com menu, mostra o botão "Abrir menu"', async () => {
    const { el } = await montar('/exportar');
    expect(el.querySelector('button[aria-label="Abrir menu"]')).not.toBeNull();
    expect(el.querySelector('h1')?.getAttribute('tabindex')).toBe('-1');
  });

  it('sem menu, não mostra o botão', async () => {
    const { el } = await montar('/ajustes/comportamentos');
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Meus comportamentos');
    expect(el.querySelector('button[aria-label="Abrir menu"]')).toBeNull();
  });
});
