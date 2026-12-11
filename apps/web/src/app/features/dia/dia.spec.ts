import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CartaoRepository } from '../../core/dados/cartao-repository';
import { CartaoStore } from '../../core/dados/cartao-store';
import { BancoCartao, IndexedDbCartaoRepository } from '../../core/dados/indexeddb-cartao-repository';
import { Relogio } from '../../core/relogio';
import { DiaPagina } from './dia';

// jsdom não implementa showModal/close do <dialog>.
const proto = HTMLDialogElement.prototype as HTMLDialogElement & Record<string, unknown>;
proto.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
proto.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open');
};

class RelogioFalso {
  readonly hoje = signal('2026-10-18');
  agora(): Date {
    return new Date('2026-10-18T21:00:00-03:00');
  }
  instante(): string {
    return this.agora().toISOString();
  }
}

const DATA = '2026-10-18';
let sequencia = 0;

async function montar() {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: CartaoRepository, useValue: new IndexedDbCartaoRepository(new BancoCartao(`dia-${++sequencia}`)) },
      { provide: Relogio, useClass: RelogioFalso },
    ],
  });
  const store = TestBed.inject(CartaoStore);
  await store.aguardarCarga();
  await store.concluirOnboarding({
    nome: 'Ana',
    alvos: ['Gastar demais'],
    lembrete: { ativo: false, horario: '21:00' },
  });
  const fixture = TestBed.createComponent(DiaPagina);
  fixture.componentRef.setInput('data', DATA);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;

  const id = (nome: string) => store.comportamentos().find((c) => c.nome === nome)?.id ?? '';
  const linha = (nome: string) => {
    const li = [...el.querySelectorAll<HTMLElement>('li.linha')].find(
      (l) => l.querySelector('.nome')?.textContent?.trim() === nome,
    );
    if (!li) throw new Error(`linha ${nome} não encontrada`);
    return li;
  };
  const marca = (nome: string) => {
    const b = linha(nome).querySelector<HTMLButtonElement>('.marca');
    if (!b) throw new Error(`marca de ${nome} não encontrada`);
    return b;
  };
  const notas = (nome: string) => [...linha(nome).querySelectorAll<HTMLButtonElement>('.intensidade')];
  const agiu = (nome: string) =>
    linha(nome).querySelector<HTMLFieldSetElement>(`fieldset[aria-label="Você agiu no impulso de ${nome}?"]`);
  const sim = (nome: string) => {
    const b = agiu(nome)?.querySelector('button');
    if (!b) throw new Error(`"agiu?" de ${nome} não encontrado`);
    return b;
  };
  const tocar = async (b: HTMLElement) => {
    b.click();
    // A gravação vai ao IndexedDB: espera o store e a tela.
    await new Promise((r) => setTimeout(r, 30));
    await fixture.whenStable();
  };
  return { fixture, el, store, id, linha, marca, notas, agiu, sim, tocar };
}

describe('DiaPagina (linhas do dia)', () => {
  it('marcar abre "Impulso" na própria linha, com rótulo para o leitor e aviso de nota faltando', async () => {
    const { store, id, linha, marca, notas, agiu, tocar } = await montar();
    expect(linha('Me ferir').querySelector('fieldset')).toBeNull();

    await tocar(marca('Me ferir'));

    expect(marca('Me ferir').getAttribute('aria-pressed')).toBe('true');
    expect(marca('Me ferir').getAttribute('aria-label')).toBe('Desmarcar Me ferir');
    expect(linha('Me ferir').querySelector('fieldset[aria-label="Impulso de Me ferir, de 0 a 5"]')).not.toBeNull();
    expect(notas('Me ferir').map((b) => b.textContent?.trim())).toEqual(['0', '1', '2', '3', '4', '5']);
    expect(notas('Me ferir').every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(agiu('Me ferir')).toBeNull();
    expect(linha('Me ferir').textContent).toContain('Falta a nota do impulso. Pode completar depois.');
    expect(store.registro(DATA, id('Me ferir'))).toMatchObject({ intensidade: null, seguiu: null });
  });

  it('nota de 1 a 5 pergunta "agiu?" sem resposta; tocar de novo na nota tira a nota', async () => {
    const { store, id, linha, marca, notas, agiu, tocar } = await montar();
    await tocar(marca('Me ferir'));
    await tocar(notas('Me ferir')[3]);

    expect(notas('Me ferir')[3].getAttribute('aria-pressed')).toBe('true');
    const grupo = agiu('Me ferir');
    expect(grupo).not.toBeNull();
    expect([...[...(grupo?.querySelectorAll('button') ?? [])]].map((b) => b.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
    ]);
    expect(linha('Me ferir').textContent).toContain('Falta dizer se agiu.');

    await tocar([...(grupo?.querySelectorAll('button') ?? [])][0]);
    expect(linha('Me ferir').querySelector('.resumo')?.textContent?.trim()).toBe('Impulso 3 · agiu: Sim');
    expect(linha('Me ferir').textContent).not.toContain('Falta');

    await tocar(notas('Me ferir')[3]);
    expect(store.registro(DATA, id('Me ferir'))).toMatchObject({ intensidade: null, seguiu: null });
    expect(notas('Me ferir').every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(agiu('Me ferir')).toBeNull();
  });

  it('impulso 0 esconde "agiu?" e grava Não', async () => {
    const { store, id, marca, notas, agiu, sim, tocar, linha } = await montar();
    await tocar(marca('Gastar demais'));
    await tocar(notas('Gastar demais')[2]);
    await tocar(sim('Gastar demais'));
    expect(store.registro(DATA, id('Gastar demais'))).toMatchObject({ intensidade: 2, seguiu: true });

    await tocar(notas('Gastar demais')[0]);
    expect(agiu('Gastar demais')).toBeNull();
    expect(store.registro(DATA, id('Gastar demais'))).toMatchObject({ intensidade: 0, seguiu: false });
    expect(linha('Gastar demais').querySelector('.resumo')?.textContent?.trim()).toBe('Impulso 0');

    // Outra nota acima de 0 volta a perguntar, sem resposta marcada.
    await tocar(notas('Gastar demais')[4]);
    expect(store.registro(DATA, id('Gastar demais'))).toMatchObject({ intensidade: 4, seguiu: null });
    expect(
      [...(agiu('Gastar demais')?.querySelectorAll('button') ?? [])].map((b) => b.getAttribute('aria-pressed')),
    ).toEqual(['false', 'false']);
  });

  it('o apoio aparece só abaixo de "Me matar" com impulso 4 ou mais, com anúncio', async () => {
    const { el, marca, notas, tocar, linha } = await montar();
    await tocar(marca('Me ferir'));
    await tocar(notas('Me ferir')[5]);
    expect(el.querySelector('cd-apoio-destaque')).toBeNull();

    await tocar(marca('Me matar'));
    await tocar(notas('Me matar')[3]);
    expect(el.querySelector('cd-apoio-destaque')).toBeNull();
    await tocar(notas('Me matar')[4]);
    expect(linha('Me matar').querySelector('cd-apoio-destaque')).not.toBeNull();
    expect(el.querySelectorAll('cd-apoio-destaque')).toHaveLength(1);
    expect(el.querySelector('[aria-live="polite"].cd-visualmente-oculto')?.textContent).toBe(
      'Apoio disponível logo abaixo de Me matar.',
    );

    await tocar(notas('Me matar')[3]);
    expect(el.querySelector('cd-apoio-destaque')).toBeNull();
  });

  it('ao marcar, o foco fica no botão e o leitor ouve o pedido da nota', async () => {
    const { el, marca, tocar } = await montar();
    const botao = marca('Me ferir');
    botao.focus();
    await tocar(botao);
    expect(document.activeElement).toBe(marca('Me ferir'));
    expect(el.querySelector('[aria-live="polite"].cd-visualmente-oculto')?.textContent).toBe(
      'Me ferir marcado. Escolha a nota do impulso.',
    );
  });

  it('linha só marcada desmarca sem perguntar; com nota, abre o diálogo', async () => {
    const { fixture, store, id, marca, notas, tocar } = await montar();
    await tocar(marca('Me ferir'));
    await tocar(marca('Me ferir'));
    expect(store.registro(DATA, id('Me ferir'))).toBeUndefined();

    await tocar(marca('Me ferir'));
    await tocar(notas('Me ferir')[1]);
    await tocar(marca('Me ferir'));
    expect(store.registro(DATA, id('Me ferir'))).toBeDefined();
    const dialogo = [...(fixture.nativeElement as HTMLElement).querySelectorAll('dialog')].find((d) =>
      d.textContent?.includes('Desmarcar Me ferir?'),
    );
    expect(dialogo?.hasAttribute('open')).toBe(true);
    expect(dialogo?.textContent).toContain('Desmarcar Me ferir?');
  });
});
