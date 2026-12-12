import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CartaoRepository } from '../../core/dados/cartao-repository';
import { CartaoStore } from '../../core/dados/cartao-store';
import { BancoCartao, IndexedDbCartaoRepository } from '../../core/dados/indexeddb-cartao-repository';
import { Relogio } from '../../core/relogio';
import { ATRASO_SALVANDO_MS, GravacaoDoDia, INTERVALO_ANOTACAO_MS } from './gravacao-do-dia';

/** Store falso: só grava a anotação, com promessas controladas pelo teste. */
class StoreFalso {
  readonly gravadas: { data: string; texto: string }[] = [];
  falhar = false;
  /** Atraso em ms de cada gravação (com timers falsos). */
  atraso = 0;
  readonly espelhos: { data: string; texto: string }[] = [];
  espelharAnotacao = vi.fn((data: string, texto: string) => {
    this.espelhos.push({ data, texto });
  });
  salvarAnotacao = vi.fn(async (data: string, texto: string) => {
    if (this.atraso) await new Promise((r) => setTimeout(r, this.atraso));
    if (this.falhar) throw new Error('disco cheio');
    this.gravadas.push({ data, texto });
  });
}

function montar() {
  TestBed.resetTestingModule();
  const store = new StoreFalso();
  TestBed.configureTestingModule({ providers: [GravacaoDoDia, { provide: CartaoStore, useValue: store }] });
  return { gravacao: TestBed.inject(GravacaoDoDia), store };
}

function ocultarPagina(estado: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => estado });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('GravacaoDoDia', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });

  it('três anotar em menos de 600 ms viram uma única gravação, com o último texto', async () => {
    const { gravacao, store } = montar();
    gravacao.anotar('2026-12-09', 'O');
    await vi.advanceTimersByTimeAsync(200);
    gravacao.anotar('2026-12-09', 'Oi');
    await vi.advanceTimersByTimeAsync(200);
    gravacao.anotar('2026-12-09', 'Oi, dia');
    expect(gravacao.textoPendente()).toBe('Oi, dia');
    await vi.advanceTimersByTimeAsync(INTERVALO_ANOTACAO_MS - 1);
    expect(store.salvarAnotacao).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(store.gravadas).toEqual([{ data: '2026-12-09', texto: 'Oi, dia' }]);
    expect(gravacao.estado()).toBe('salvo');
    expect(gravacao.textoPendente()).toBeNull();
  });

  it('visibilitychange para hidden e pagehide gravam na hora o que está pendente', async () => {
    const { gravacao, store } = montar();
    gravacao.anotar('2026-12-09', 'antes de sair');
    ocultarPagina('hidden');
    await vi.advanceTimersByTimeAsync(0);
    expect(store.gravadas).toEqual([{ data: '2026-12-09', texto: 'antes de sair' }]);

    gravacao.anotar('2026-12-09', 'pagehide');
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(0);
    expect(store.gravadas.at(-1)?.texto).toBe('pagehide');
    // Voltar a ficar visível não grava nada.
    ocultarPagina('visible');
    await vi.advanceTimersByTimeAsync(INTERVALO_ANOTACAO_MS);
    expect(store.salvarAnotacao).toHaveBeenCalledTimes(2);
  });

  it('destruir o componente grava o pendente e para de escutar', async () => {
    const { gravacao, store } = montar();
    gravacao.anotar('2026-12-09', 'fechei a página');
    TestBed.resetTestingModule();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.gravadas).toEqual([{ data: '2026-12-09', texto: 'fechei a página' }]);
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(INTERVALO_ANOTACAO_MS);
    expect(store.salvarAnotacao).toHaveBeenCalledTimes(1);
  });

  it('trocar de data grava na hora o texto da data anterior', async () => {
    const { gravacao, store } = montar();
    gravacao.anotar('2026-12-08', 'ontem');
    gravacao.anotar('2026-12-09', 'hoje');
    await vi.advanceTimersByTimeAsync(0);
    expect(store.gravadas).toEqual([{ data: '2026-12-08', texto: 'ontem' }]);
    await vi.advanceTimersByTimeAsync(INTERVALO_ANOTACAO_MS);
    expect(store.gravadas.at(-1)).toEqual({ data: '2026-12-09', texto: 'hoje' });
  });

  it('gravações em fila: um texto antigo, mais lento, nunca é gravado depois do mais novo', async () => {
    const { gravacao, store } = montar();
    store.atraso = 500;
    gravacao.anotar('2026-12-09', 'velho');
    void gravacao.descarregar();
    store.atraso = 10;
    gravacao.anotar('2026-12-09', 'novo');
    void gravacao.descarregar();
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.gravadas.map((g) => g.texto)).toEqual(['velho', 'novo']);
    expect(gravacao.textoPendente()).toBeNull();
  });

  it('"salvando" só aparece depois de 1 s; gravação rápida vai direto para "salvo"', async () => {
    const { gravacao, store } = montar();
    store.atraso = 300;
    await Promise.all([
      gravacao.executar(() => store.salvarAnotacao('2026-12-09', 'a')),
      vi.advanceTimersByTimeAsync(300),
    ]);
    expect(gravacao.estado()).toBe('salvo');

    store.atraso = 2500;
    const lenta = gravacao.executar(() => store.salvarAnotacao('2026-12-09', 'b'));
    await vi.advanceTimersByTimeAsync(ATRASO_SALVANDO_MS - 1);
    expect(gravacao.estado()).toBe('salvo');
    await vi.advanceTimersByTimeAsync(1);
    expect(gravacao.estado()).toBe('salvando');
    await vi.advanceTimersByTimeAsync(1500);
    await lenta;
    expect(gravacao.estado()).toBe('salvo');
  });

  it('com o repositório falhando: estado "erro", texto mantido, e tentar de novo grava quando ele volta', async () => {
    const { gravacao, store } = montar();
    store.falhar = true;
    gravacao.anotar('2026-12-09', 'não pode sumir');
    await vi.advanceTimersByTimeAsync(INTERVALO_ANOTACAO_MS);
    expect(gravacao.estado()).toBe('erro');
    expect(gravacao.temFalha()).toBe(true);
    expect(gravacao.textoPendente()).toBe('não pode sumir');

    // Ainda falhando: continua em erro.
    expect(await gravacao.tentarDeNovo()).toBe(false);
    expect(gravacao.estado()).toBe('erro');

    store.falhar = false;
    expect(await gravacao.tentarDeNovo()).toBe(true);
    expect(store.gravadas).toEqual([{ data: '2026-12-09', texto: 'não pode sumir' }]);
    expect(gravacao.estado()).toBe('salvo');
    expect(gravacao.textoPendente()).toBeNull();
  });

  it('tentar de novo refaz os toques que falharam, em ordem', async () => {
    const { gravacao } = montar();
    const feitos: string[] = [];
    let falhar = true;
    const toque = (nome: string) => async () => {
      if (falhar) throw new Error('falhou');
      feitos.push(nome);
    };
    expect(await gravacao.executar(toque('marcar'))).toBe(false);
    expect(await gravacao.executar(toque('nota 3'))).toBe(false);
    expect(gravacao.estado()).toBe('erro');
    falhar = false;
    expect(await gravacao.tentarDeNovo()).toBe(true);
    expect(feitos).toEqual(['marcar', 'nota 3']);
    expect(gravacao.estado()).toBe('salvo');
  });

  it('toque mais novo da mesma chave descarta a falha antiga: tentar de novo não refaz o velho', async () => {
    const { gravacao } = montar();
    const feitos: string[] = [];
    let falhar = true;
    const toque = (nome: string) => async () => {
      if (falhar) throw new Error('falhou');
      feitos.push(nome);
    };
    expect(await gravacao.executar(toque('impulso 3'), 'linha')).toBe(false);
    expect(await gravacao.executar(toque('outra linha'), 'outra')).toBe(false);
    falhar = false;
    expect(await gravacao.executar(toque('impulso 4'), 'linha')).toBe(true);
    expect(await gravacao.tentarDeNovo()).toBe(true);
    expect(feitos).toEqual(['impulso 4', 'outra linha']);
  });

  it('um toque antigo que falha depois do mais novo da mesma chave não volta para a lista', async () => {
    const { gravacao } = montar();
    let soltar: (erro: Error) => void = () => undefined;
    const lento = gravacao.executar(() => new Promise<void>((_, rejeitar) => (soltar = rejeitar)), 'linha');
    expect(await gravacao.executar(async () => undefined, 'linha')).toBe(true);
    soltar(new Error('falhou'));
    expect(await lento).toBe(false);
    expect(gravacao.temFalha()).toBe(false);
    expect(gravacao.estado()).toBe('salvo');
  });

  it('o mapa do toque mais novo por chave não cresce: a chave sai quando o mais novo grava', async () => {
    const { gravacao } = montar();
    const mapa = (gravacao as unknown as { ultimoToque: Map<string, unknown> }).ultimoToque;
    for (let i = 0; i < 20; i++) await gravacao.executar(async () => undefined, `2026-12-09|linha-${i}`);
    expect(mapa.size).toBe(0);

    let falhar = true;
    const toque = async () => {
      if (falhar) throw new Error('falhou');
    };
    expect(await gravacao.executar(toque, 'linha')).toBe(false);
    expect(mapa.size).toBe(1);
    falhar = false;
    expect(await gravacao.tentarDeNovo()).toBe(true);
    expect(mapa.size).toBe(0);
  });

  it('cada tecla vai para o espelho na hora, antes do intervalo', async () => {
    const { gravacao, store } = montar();
    gravacao.anotar('2026-12-09', 'O');
    gravacao.anotar('2026-12-09', 'Oi');
    expect(store.espelhos).toEqual([
      { data: '2026-12-09', texto: 'O' },
      { data: '2026-12-09', texto: 'Oi' },
    ]);
    expect(store.salvarAnotacao).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(INTERVALO_ANOTACAO_MS);
    // A gravação não reescreve o espelho quando chega a vez dela.
    expect(store.salvarAnotacao).toHaveBeenCalledWith('2026-12-09', 'Oi', { espelhar: false });
  });

  it('texto novo da mesma data substitui a falha antiga (o antigo não é regravado por cima)', async () => {
    const { gravacao, store } = montar();
    store.falhar = true;
    gravacao.anotar('2026-12-09', 'antigo');
    await gravacao.descarregar();
    store.falhar = false;
    gravacao.anotar('2026-12-09', 'novo');
    await gravacao.descarregar();
    expect(gravacao.estado()).toBe('salvo');
    expect(await gravacao.tentarDeNovo()).toBe(true);
    expect(store.gravadas.map((g) => g.texto)).toEqual(['novo']);
  });
});

describe('GravacaoDoDia com o store de verdade', () => {
  class RelogioFalso {
    readonly hoje = signal('2026-12-11');
    agora() {
      return new Date('2026-12-11T21:00:00-03:00');
    }
    instante() {
      return this.agora().toISOString();
    }
  }

  afterEach(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    localStorage.clear();
  });

  it('texto pendente: ao esconder a página antes do intervalo, o Dia já tem o texto', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        GravacaoDoDia,
        {
          provide: CartaoRepository,
          useValue: new IndexedDbCartaoRepository(new BancoCartao(`gravacao-${Date.now()}`)),
        },
        { provide: Relogio, useClass: RelogioFalso },
      ],
    });
    const store = TestBed.inject(CartaoStore);
    await store.aguardarCarga();
    const gravacao = TestBed.inject(GravacaoDoDia);
    gravacao.anotar('2026-12-10', 'Dia pesado, mas fui à aula.');
    ocultarPagina('hidden');
    await gravacao.descarregar();
    expect(store.dados()?.dias.find((d) => d.data === '2026-12-10')?.anotacao).toBe('Dia pesado, mas fui à aula.');
  });

  it('com uma gravação presa no banco, o espelho já tem o texto mais novo ao esconder a página', async () => {
    const repo = new IndexedDbCartaoRepository(new BancoCartao(`gravacao-presa-${Date.now()}`));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        GravacaoDoDia,
        { provide: CartaoRepository, useValue: repo },
        { provide: Relogio, useClass: RelogioFalso },
      ],
    });
    const store = TestBed.inject(CartaoStore);
    await store.aguardarCarga();
    const gravacao = TestBed.inject(GravacaoDoDia);
    const chave = 'cd.espelho-anotacao.2026-12-10';

    // A gravação de "A" fica presa no IndexedDB (Safari iOS lento).
    const original = repo.salvar.bind(repo);
    let soltar: () => void = () => undefined;
    const presa = new Promise<void>((r) => (soltar = r));
    vi.spyOn(repo, 'salvar').mockImplementation(async (m) => {
      await presa;
      await original(m);
    });
    gravacao.anotar('2026-12-10', 'A');
    void gravacao.descarregar();
    await new Promise((r) => setTimeout(r, 0));
    expect(repo.salvar).toHaveBeenCalledTimes(1);

    gravacao.anotar('2026-12-10', 'AB');
    ocultarPagina('hidden');
    // Se o app morrer agora, a próxima carga recupera "AB".
    expect(localStorage.getItem(chave)).toBe('AB');

    soltar();
    await gravacao.descarregar();
    expect(store.dados()?.dias.find((d) => d.data === '2026-12-10')?.anotacao).toBe('AB');
    expect(localStorage.getItem(chave)).toBeNull();
  });
});
