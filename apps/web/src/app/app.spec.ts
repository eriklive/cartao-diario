import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Dados } from '@cartao/shared/models';
import { App } from './app';
import { CartaoRepository } from './core/dados/cartao-repository';
import { CartaoStore } from './core/dados/cartao-store';

const VAZIO: Dados = { perfil: null, comportamentos: [], dias: [], registros: [], fechamentos: [] };

/** Repositório cuja primeira leitura dá certo ou falha; o teste emite as seguintes. */
class RepositorioFalso extends CartaoRepository {
  observador: { next?: (d: Dados) => void; error?: (e: unknown) => void } = {};
  constructor(private primeiraFalha: boolean) {
    super();
  }
  observar() {
    return {
      subscribe: (o: { next?: (d: Dados) => void; error?: (e: unknown) => void }) => {
        this.observador = o;
        queueMicrotask(() => (this.primeiraFalha ? o.error?.(new Error('bloqueado')) : o.next?.(VAZIO)));
        return { unsubscribe: () => undefined };
      },
    };
  }
  lerTudo(): Promise<Dados> {
    return Promise.reject(new Error('não usado'));
  }
  salvar(): Promise<void> {
    return Promise.resolve();
  }
  substituirTudo(): Promise<void> {
    return Promise.resolve();
  }
}

async function montar(primeiraFalha: boolean) {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const repo = new RepositorioFalso(primeiraFalha);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: CartaoRepository, useValue: repo }],
  });
  await TestBed.inject(CartaoStore).aguardarCarga();
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, repo };
}

describe('App (falha ao ler os dados)', () => {
  it('a primeira leitura falha: troca o app pela tela "Não foi possível abrir seus dados", com o CVV', async () => {
    const { el } = await montar(true);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Não foi possível abrir seus dados');
    expect(el.querySelector('cd-apoio-cvv')).not.toBeNull();
    expect(el.querySelector('router-outlet')).toBeNull();
  });

  it('a falha vem depois de carregar (releitura): mantém as telas no router-outlet', async () => {
    const { el, fixture, repo } = await montar(false);
    expect(el.querySelector('router-outlet')).not.toBeNull();
    repo.observador.error?.(new Error('outra aba gravou e a leitura falhou'));
    await fixture.whenStable();
    expect(TestBed.inject(CartaoStore).erro()).toBeInstanceOf(Error);
    expect(el.querySelector('router-outlet')).not.toBeNull();
    expect(el.textContent).not.toContain('Não foi possível abrir seus dados');
  });
});
