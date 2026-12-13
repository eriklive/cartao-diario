import { ApplicationRef, ChangeDetectionStrategy, Component, ElementRef, signal, viewChild } from '@angular/core';
import { ViewportScroller } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { CLASSE_ROLAGEM_TRAVADA, Folha } from './folha';

// jsdom não implementa showModal/close do <dialog>.
const proto = HTMLDialogElement.prototype as HTMLDialogElement & Record<string, unknown>;
proto.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
proto.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open');
};

@Component({ selector: 'cd-raiz-teste', template: '' })
class Vazio {}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Folha],
  template: `
    <button #abridor type="button">Abrir</button>
    <button #substituto type="button">Substituto</button>
    <cd-folha
      [aberta]="aberta()"
      [devolverFocoA]="substituir"
      rotuladoPor="titulo"
      (fechar)="fechamentos = fechamentos + 1; aberta.set(false)"
    >
      <h2 id="titulo">Título</h2>
      <button type="button" cdFolhaRodape>Fechar</button>
    </cd-folha>
  `,
})
class Anfitriao {
  readonly aberta = signal(false);
  fechamentos = 0;
  readonly abridor = viewChild.required<ElementRef<HTMLButtonElement>>('abridor');
  readonly substituto = viewChild.required<ElementRef<HTMLButtonElement>>('substituto');
  readonly substituir = () => this.substituto().nativeElement;
}

/** Desmontagens pendentes (raiz do app de teste), feitas no `afterEach`. */
const desmontar: (() => void)[] = [];

async function montar(comRouter = false) {
  TestBed.resetTestingModule();
  if (comRouter) {
    TestBed.configureTestingModule({
      providers: [
        // Como no app: rolar para o topo a cada navegação.
        provideRouter([{ path: '**', component: Vazio }], withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
      ],
    });
    // Inicializa como o app: o bootstrap liga a navegação inicial e o RouterScroller de verdade.
    const raiz = document.createElement('cd-raiz-teste');
    document.body.appendChild(raiz);
    const app = TestBed.inject(ApplicationRef).bootstrap(Vazio, raiz);
    desmontar.push(() => {
      app.destroy();
      raiz.remove();
    });
    await new Promise((r) => setTimeout(r));
  }
  history.replaceState({ ...(history.state ?? {}), pagina: 1 }, '');
  const fixture = TestBed.createComponent(Anfitriao);
  document.body.appendChild(fixture.nativeElement);
  await fixture.whenStable();
  const host = fixture.componentInstance;
  const dialogo = (fixture.nativeElement as HTMLElement).querySelector('dialog') as HTMLDialogElement;
  const push = vi.spyOn(history, 'pushState');
  const back = vi.spyOn(history, 'back').mockImplementation(() => {
    // Simula o navegador: sai da entrada da folha e dispara popstate.
    const { cdFolha: _marca, ...semMarca } = (history.state ?? {}) as Record<string, unknown>;
    history.replaceState(semMarca, '');
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  });
  const abrir = async () => {
    host.abridor().nativeElement.focus();
    host.aberta.set(true);
    await fixture.whenStable();
  };
  const fechar = async () => {
    host.aberta.set(false);
    await fixture.whenStable();
  };
  return { fixture, host, dialogo, push, back, abrir, fechar };
}

describe('cd-folha', () => {
  afterEach(() => {
    while (desmontar.length) desmontar.pop()?.();
    vi.restoreAllMocks();
    document.documentElement.classList.remove(CLASSE_ROLAGEM_TRAVADA);
  });

  it('ao abrir, empilha uma entrada com a mesma URL e marca o estado, mantendo o estado do Router', async () => {
    const { dialogo, push, abrir } = await montar();
    const url = location.href;
    await abrir();
    expect(dialogo.open).toBe(true);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][0]).toEqual({ pagina: 1, cdFolha: true });
    expect(push.mock.calls[0][2]).toBeUndefined();
    expect(location.href).toBe(url);
  });

  it('o voltar do sistema (popstate sem a entrada da folha) emite fechar, sem chamar history.back()', async () => {
    const { host, dialogo, back, abrir, fixture } = await montar();
    await abrir();
    const { cdFolha: _marca, ...semMarca } = (history.state ?? {}) as Record<string, unknown>;
    history.replaceState(semMarca, '');
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    await fixture.whenStable();
    expect(host.fechamentos).toBe(1);
    expect(dialogo.open).toBe(false);
    expect(back).not.toHaveBeenCalled();
  });

  it('fechar pelo input consome a entrada com um único history.back() e ignora o popstate dele', async () => {
    const { host, back, abrir, fechar } = await montar();
    await abrir();
    await fechar();
    expect(back).toHaveBeenCalledTimes(1);
    expect(host.fechamentos).toBe(0);
  });

  it('Esc (cancel) emite fechar, e o fechamento consome a entrada', async () => {
    const { host, dialogo, back, abrir, fixture } = await montar();
    await abrir();
    const cancel = new Event('cancel', { cancelable: true });
    dialogo.dispatchEvent(cancel);
    await fixture.whenStable();
    expect(cancel.defaultPrevented).toBe(true);
    expect(host.fechamentos).toBe(1);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('se o navegador fecha o <dialog> sozinho (sem cancel), destrava, consome a entrada e avisa o pai', async () => {
    const { host, dialogo, back, abrir, fixture } = await montar();
    await abrir();
    // CloseWatcher sem ativação recente: fecha direto e só dispara `close`.
    dialogo.close();
    dialogo.dispatchEvent(new Event('close'));
    await fixture.whenStable();
    expect(host.fechamentos).toBe(1);
    expect(host.aberta()).toBe(false);
    expect(document.documentElement.classList.contains(CLASSE_ROLAGEM_TRAVADA)).toBe(false);
    expect(back).toHaveBeenCalledTimes(1);
    expect(history.state?.cdFolha).toBeFalsy();
    expect(document.activeElement).toBe(host.abridor().nativeElement);

    // Reabre normalmente depois.
    await abrir();
    expect(dialogo.open).toBe(true);
  });

  it('o close disparado pelo próprio fechamento não emite fechar de novo', async () => {
    const { host, dialogo, back, abrir, fechar } = await montar();
    await abrir();
    await fechar();
    dialogo.dispatchEvent(new Event('close'));
    expect(host.fechamentos).toBe(0);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('destruída aberta, não chama history.back() e solta a trava de rolagem', async () => {
    const { fixture, back, abrir } = await montar();
    await abrir();
    fixture.destroy();
    expect(back).not.toHaveBeenCalled();
    expect(document.documentElement.classList.contains(CLASSE_ROLAGEM_TRAVADA)).toBe(false);
  });

  it('a classe de trava de rolagem entra ao abrir e sai ao fechar', async () => {
    const { abrir, fechar } = await montar();
    expect(document.documentElement.classList.contains(CLASSE_ROLAGEM_TRAVADA)).toBe(false);
    await abrir();
    expect(document.documentElement.classList.contains(CLASSE_ROLAGEM_TRAVADA)).toBe(true);
    await fechar();
    expect(document.documentElement.classList.contains(CLASSE_ROLAGEM_TRAVADA)).toBe(false);
  });

  it('devolve o foco a quem abriu; se ele saiu do documento, ao substituto', async () => {
    const { host, abrir, fechar } = await montar();
    await abrir();
    await fechar();
    expect(document.activeElement).toBe(host.abridor().nativeElement);

    await abrir();
    host.abridor().nativeElement.remove();
    await fechar();
    expect(document.activeElement).toBe(host.substituto().nativeElement);
  });

  it('toque no fundo (fora do retângulo) fecha; toque dentro não', async () => {
    const { host, dialogo, abrir } = await montar();
    await abrir();
    vi.spyOn(dialogo, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 300, 400, 500));
    dialogo.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 400 }));
    expect(host.fechamentos).toBe(0);
    dialogo.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 100 }));
    expect(host.fechamentos).toBe(1);
  });

  it('o rodapé [cdFolhaRodape] fica fora da área que rola', async () => {
    const { dialogo } = await montar();
    const fechar = [...dialogo.querySelectorAll('button')].find((b) => b.textContent === 'Fechar');
    expect(fechar?.closest('.rodape')).not.toBeNull();
    expect(fechar?.closest('.corpo')).toBeNull();
    expect(dialogo.querySelector('.corpo h2')?.textContent).toBe('Título');
  });

  it('depois do popstate da própria entrada, devolve a rolagem que o Router levou ao topo', async () => {
    const { abrir, fechar } = await montar(true);
    const ordem: string[] = [];
    vi.spyOn(TestBed.inject(ViewportScroller), 'scrollToPosition').mockImplementation((p) => {
      ordem.push(`router:${p.join(',')}`);
    });
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(((o: ScrollToOptions) => {
      ordem.push(`folha:${o.left},${o.top}`);
    }) as typeof window.scrollTo);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 300 });
    try {
      await abrir();
      await fechar();
      await new Promise((r) => setTimeout(r, 50));
      // O Router rola para o topo (navegação ignorada, mesma URL) e a folha devolve a posição logo depois.
      expect(ordem).toEqual(['router:0,0', 'folha:0,300']);
      expect(scrollTo).toHaveBeenCalledWith({ left: 0, top: 300, behavior: 'instant' });
    } finally {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    }
  });

  it('sem o evento do Router, não mexe na rolagem', async () => {
    const { abrir, fechar } = await montar();
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    await abrir();
    await fechar();
    await new Promise((r) => setTimeout(r, 50));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('a raiz do app de teste é desmontada depois de cada teste', () => {
    // O teste anterior (com Router) montou a raiz; o afterEach dele a removeu.
    expect(document.querySelector('cd-raiz-teste')).toBeNull();
  });
});
