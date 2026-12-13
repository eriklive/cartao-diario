import { ApplicationRef, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CartaoRepository } from '../../core/dados/cartao-repository';
import { CartaoStore } from '../../core/dados/cartao-store';
import { BancoCartao, IndexedDbCartaoRepository } from '../../core/dados/indexeddb-cartao-repository';
import { Relogio } from '../../core/relogio';
import type { Dados } from '@cartao/shared/models';
import { somarDias } from '@cartao/shared/domain';
import { HistoricoPagina, anuncioDeCarga, textoHabilidades } from './historico';
import { PosicaoHistorico } from './posicao-historico';

/** Quinta, 22 de outubro de 2026. */
const HOJE = '2026-10-22';

class RelogioFalso {
  readonly hoje = signal(HOJE);
  agora(): Date {
    return new Date('2026-10-22T21:00:00-03:00');
  }
  instante(): string {
    return this.agora().toISOString();
  }
}

let sequencia = 0;

async function montar(
  preparar: (store: CartaoStore, id: (nome: string) => string) => Promise<void> = () => Promise.resolve(),
) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: CartaoRepository,
        useValue: new IndexedDbCartaoRepository(new BancoCartao(`historico-${++sequencia}`)),
      },
      { provide: Relogio, useClass: RelogioFalso },
    ],
  });
  const store = TestBed.inject(CartaoStore);
  await store.aguardarCarga();
  await store.concluirOnboarding({
    nome: 'Ana',
    alvos: ['Autovalidação'],
    lembrete: { ativo: false, horario: '21:00' },
  });
  const id = (nome: string) => store.comportamentos().find((c) => c.nome === nome)?.id ?? '';
  await preparar(store, id);
  const fixture = TestBed.createComponent(HistoricoPagina);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, store };
}

const texto = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

describe('textoHabilidades', () => {
  it('junta habilidades e H, no singular e no plural', () => {
    expect(textoHabilidades({ habilidades: 3, usoHabilidade: 5 })).toBe('3 habilidades · H 5');
    expect(textoHabilidades({ habilidades: 1, usoHabilidade: null })).toBe('1 habilidade');
    expect(textoHabilidades({ habilidades: 0, usoHabilidade: 0 })).toBe('H 0');
    expect(textoHabilidades({ habilidades: 0, usoHabilidade: null })).toBe('');
  });
});

describe('HistoricoPagina', () => {
  it('agrupa os dias por semana, da mais recente para a mais antiga, com h2, contagem, situação e link do fechamento', async () => {
    const { el } = await montar(async (store, id) => {
      await store.salvarResposta('2026-10-21', id('Me ferir'), { intensidade: 4, seguiu: false });
      await store.salvarResposta('2026-10-21', id('Autovalidação'), { intensidade: 2, seguiu: null });
      for (const h of ['tolerancia.tip', 'regulacao.acao-oposta', 'atencao-plena.mente-sabia']) {
        await store.marcarHabilidadeDoDia('2026-10-21', h, true);
      }
      await store.concluirDia('2026-10-12');
      await store.salvarFechamento(
        '2026-10-12',
        { tarefaCasa: '', resultadoTarefa: '', progresso: 0, entradasSessao: {}, notasTerapeuta: '' },
        true,
      );
    });

    const semanas = [...el.querySelectorAll('section.semana')];
    expect(semanas.map((s) => texto(s.querySelector('h2')))).toEqual(['19–25 out · esta semana', '12–18 out']);
    expect(texto(semanas[0].querySelector('.situacao'))).toBe('Em aberto');
    expect(semanas[0].querySelector('a.fechamento')?.getAttribute('href')).toBe('/semana/2026-10-19');
    expect(texto(semanas[0].querySelector('a.fechamento'))).toBe('Fechar a semana');
    expect(texto(semanas[1].querySelector('.situacao'))).toBe('Fechada');
    expect(texto(semanas[1].querySelector('a.fechamento'))).toBe('Ver fechamento');

    // Esta semana: qui (hoje), qua, ter, seg; nada de sexta em diante.
    const dias = [...semanas[0].querySelectorAll('a.dia__link')];
    expect(dias.map((a) => a.getAttribute('href'))).toEqual([
      '/dia/2026-10-22?origem=historico',
      '/dia/2026-10-21?origem=historico',
      '/dia/2026-10-20?origem=historico',
      '/dia/2026-10-19?origem=historico',
    ]);
    expect(texto(dias[0])).toContain('Hoje');
    expect(texto(dias[0])).toContain('Ainda não preenchido');
    expect(texto(dias[0])).toContain('Preencher hoje');

    const quarta = dias[1];
    expect(quarta.querySelector('cd-selo-intensidade')?.textContent?.trim()).toBe('4');
    expect([...quarta.querySelectorAll('.dia__comportamento')].map(texto)).toEqual([
      '4Me ferir 4 · não agiu',
      'Autovalidação 2',
    ]);
    expect(texto(quarta)).toContain('3 habilidades');
    expect(quarta.getAttribute('aria-label')).toBe(
      'Quarta, 21 de outubro: Me ferir, impulso 4, não agiu; Autovalidação, impulso 2; 3 habilidades',
    );
    expect(texto(dias[2])).toContain('Sem registro');
    expect(dias[2].closest('li')?.classList).toContain('dia--compacto');

    // Semana passada: começa no primeiro dia (12 out, concluído sem nada).
    const passada = [...semanas[1].querySelectorAll('li')];
    expect(texto(passada.at(-1))).toContain('Nada marcado: tudo conta como 0');
    expect(el.querySelector('a[href="tel:188"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Seu diário começa hoje');
  });

  it('3 ou mais dias seguidos sem registro fora da janela viram uma linha de texto, sem link', async () => {
    const { el } = await montar(async (store, id) => {
      await store.salvarResposta('2026-10-05', id('Me ferir'), { intensidade: 1, seguiu: false });
    });
    const sequencias = [...el.querySelectorAll('li.sequencia')];
    expect(sequencias.map(texto)).toContain('6 a 11 out · sem registro');
    expect(sequencias.every((li) => !li.querySelector('a'))).toBe(true);
  });

  it('semanas seguidas sem registro viram um bloco neutro, sem link', async () => {
    const { el } = await montar(async (store, id) => {
      await store.salvarResposta('2026-09-21', id('Me ferir'), { intensidade: 1, seguiu: false });
    });
    const bloco = el.querySelector('section.vazias');
    expect(texto(bloco?.querySelector('h2'))).toBe('2 semanas sem registro');
    expect(texto(bloco?.querySelector('p'))).toBe('28 set a 11 out');
    expect(bloco?.querySelector('a')).toBeNull();
  });

  it('só hoje, sem nada: "Seu diário começa hoje…" e o botão "Preencher hoje"', async () => {
    const { el } = await montar();
    expect(el.querySelectorAll('section.semana')).toHaveLength(1);
    expect(texto(el.querySelector('.inicial p'))).toBe(
      'Seu diário começa hoje. Cada dia que você registrar vira uma página aqui.',
    );
    const botao = el.querySelector('.inicial a');
    expect(texto(botao)).toBe('Preencher hoje');
    expect(botao?.getAttribute('href')).toBe('/dia/2026-10-22');
  });

  it('o nome atual do comportamento aparece nos dias antigos', async () => {
    const { el, fixture, store } = await montar(async (store, id) => {
      await store.salvarResposta('2026-10-14', id('Autovalidação'), { intensidade: 3, seguiu: true });
    });
    expect(el.textContent).toContain('Autovalidação 3 · agiu');
    await store.renomearComportamento(
      store.comportamentos().find((c) => c.nome === 'Autovalidação')?.id ?? '',
      'Me validar',
    );
    await fixture.whenStable();
    expect(el.textContent).toContain('Me validar 3 · agiu');
  });
});

describe('anuncioDeCarga', () => {
  it('conta as semanas e avisa quando chegou ao começo', () => {
    expect(anuncioDeCarga(4, false)).toBe('Mais 4 semanas carregadas.');
    expect(anuncioDeCarga(1, false)).toBe('Mais 1 semana carregada.');
    expect(anuncioDeCarga(2, true)).toBe('Mais 2 semanas carregadas. Este é o começo do seu diário.');
  });
});

describe('HistoricoPagina (carga por partes)', () => {
  it('com 10 semanas mostra 4, depois 8, depois 10; anuncia, leva o foco ao primeiro grupo novo e o botão some no fim', async () => {
    const { el, fixture } = await montar(async (store, id) => {
      // Uma segunda-feira com registro em cada uma das 10 semanas (19 out para trás).
      for (let i = 0; i < 10; i++) {
        await store.salvarResposta(somarDias('2026-10-19', -7 * i), id('Me ferir'), { intensidade: 1, seguiu: false });
      }
    });
    const titulos = () => [...el.querySelectorAll('section.semana h2')].map((h) => texto(h));
    const botao = () =>
      [...el.querySelectorAll('button')].find((b) => texto(b) === 'Mostrar semanas anteriores') as
        | HTMLButtonElement
        | undefined;
    const anuncio = () => texto(el.querySelector('[aria-live="polite"]'));
    const tocar = async () => {
      botao()?.click();
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
    };

    expect(titulos()).toHaveLength(4);
    expect(el.textContent).not.toContain('Começo do seu diário');

    await tocar();
    expect(titulos()).toHaveLength(8);
    expect(anuncio()).toBe('Mais 4 semanas carregadas.');
    expect(document.activeElement?.textContent?.trim()).toBe(titulos()[4]);
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');

    await tocar();
    expect(titulos()).toHaveLength(10);
    expect(anuncio()).toBe('Mais 2 semanas carregadas. Este é o começo do seu diário.');
    expect(document.activeElement?.textContent?.trim()).toBe(titulos()[8]);
    expect(botao()).toBeUndefined();
    expect(texto(el.querySelector('.comeco'))).toBe('Começo do seu diário: 17 ago 2026.');
    // O fim vem antes do CVV.
    const comeco = el.querySelector('.comeco') as Element;
    const cvv = el.querySelector('cd-apoio-cvv') as Element;
    expect(comeco.compareDocumentPosition(cvv) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

@Component({ template: '' })
class TelaVazia {}

describe('HistoricoPagina (voltar ao mesmo ponto)', () => {
  /** Uma segunda-feira com registro em cada uma das 10 semanas, com as rotas do dia, de Hoje e do Histórico. */
  async function montarComRotas() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'dia/:data', component: TelaVazia },
          { path: 'hoje', component: TelaVazia },
          { path: 'historico', component: HistoricoPagina },
        ]),
        {
          provide: CartaoRepository,
          useValue: new IndexedDbCartaoRepository(new BancoCartao(`historico-${++sequencia}`)),
        },
        { provide: Relogio, useClass: RelogioFalso },
      ],
    });
    const store = TestBed.inject(CartaoStore);
    await store.aguardarCarga();
    await store.concluirOnboarding({ nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } });
    const id = store.comportamentos().find((c) => c.nome === 'Me ferir')?.id ?? '';
    for (let i = 0; i < 10; i++) {
      await store.salvarResposta(somarDias('2026-10-19', -7 * i), id, { intensidade: 1, seguiu: false });
    }
    const harness = await RouterTestingHarness.create();
    const posicao = TestBed.inject(PosicaoHistorico);
    /** Abre o Histórico vindo de `url` e espera o foco ser levado. */
    const abrirHistoricoVindoDe = async (url: string) => {
      await harness.navigateByUrl(url);
      await harness.navigateByUrl('/historico', HistoricoPagina);
      await new Promise((r) => setTimeout(r));
      await harness.fixture.whenStable();
      return harness.routeNativeElement as HTMLElement;
    };
    return { posicao, abrirHistoricoVindoDe };
  }
  const titulos = (el: HTMLElement) => el.querySelectorAll('section.semana h2').length;

  it('voltando do dia da 6ª semana aberto pelo Histórico: abre 2 lotes, foca o link do dia e limpa o dia em foco', async () => {
    const { posicao, abrirHistoricoVindoDe } = await montarComRotas();
    posicao.lembrarDia('2026-09-14');
    const el = await abrirHistoricoVindoDe('/dia/2026-09-14?origem=historico');
    expect(titulos(el)).toBe(8);
    expect(document.activeElement?.id).toBe('dia-2026-09-14');
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Segunda, 14 de setembro/);
    expect(posicao.diaEmFoco).toBeNull();
  });

  it('dia numa sequência recolhida: o foco vai para a linha da sequência', async () => {
    const { posicao, abrirHistoricoVindoDe } = await montarComRotas();
    posicao.lembrarDia('2026-10-07');
    const el = await abrirHistoricoVindoDe('/dia/2026-10-07?origem=historico');
    const ativo = document.activeElement as HTMLElement;
    expect(ativo.classList.contains('sequencia')).toBe(true);
    expect(ativo.getAttribute('tabindex')).toBe('-1');
    expect(el.contains(ativo)).toBe(true);
  });

  it('por outro caminho (ex.: Concluir levou a Hoje): abre do topo, com 1 lote, e descarta o dia guardado', async () => {
    const { posicao, abrirHistoricoVindoDe } = await montarComRotas();
    posicao.lembrarDia('2026-09-14');
    posicao.lembrarLotes(2);
    const el = await abrirHistoricoVindoDe('/hoje');
    expect(titulos(el)).toBe(4);
    expect(document.activeElement?.id).not.toBe('dia-2026-09-14');
    expect(posicao.diaEmFoco).toBeNull();
  });

  it('dia aberto sem a origem (por Hoje) também não restaura', async () => {
    const { posicao, abrirHistoricoVindoDe } = await montarComRotas();
    posicao.lembrarDia('2026-09-14');
    const el = await abrirHistoricoVindoDe('/dia/2026-09-14');
    expect(titulos(el)).toBe(4);
  });

  it('"Mostrar semanas anteriores" guarda os lotes, reabertos na volta do dia', async () => {
    const { posicao, abrirHistoricoVindoDe } = await montarComRotas();
    let el = await abrirHistoricoVindoDe('/hoje');
    [...el.querySelectorAll('button')].find((b) => texto(b) === 'Mostrar semanas anteriores')?.click();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(posicao.lotes).toBe(2);
    posicao.lembrarDia('2026-10-19');
    el = await abrirHistoricoVindoDe('/dia/2026-10-19?origem=historico');
    expect(titulos(el)).toBe(8);
  });
});

/** Repositório que falha nas primeiras `falhas` leituras e depois funciona, vazio e configurado. */
class RepositorioInstavel extends CartaoRepository {
  leituras = 0;
  /** Última assinatura, para o teste emitir de novo (como o canal entre abas faz). */
  observador: { next?: (d: Dados) => void; error?: (e: unknown) => void } = {};
  constructor(private falhas: number) {
    super();
  }
  observar() {
    return {
      subscribe: (o: { next?: (d: Dados) => void; error?: (e: unknown) => void }) => {
        this.observador = o;
        const falha = this.leituras++ < this.falhas;
        queueMicrotask(() =>
          falha
            ? o.error?.(new Error('IndexedDB indisponível'))
            : o.next?.({ perfil: null, comportamentos: [], dias: [], registros: [], fechamentos: [] }),
        );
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

describe('HistoricoPagina (erro de leitura)', () => {
  async function montarComFalhas(falhas: number) {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const repo = new RepositorioInstavel(falhas);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CartaoRepository, useValue: repo },
        { provide: Relogio, useClass: RelogioFalso },
      ],
    });
    const store = TestBed.inject(CartaoStore);
    await store.aguardarCarga();
    const fixture = TestBed.createComponent(HistoricoPagina);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const tentar = async () => {
      ([...el.querySelectorAll('button')].find((b) => texto(b) === 'Tentar de novo') as HTMLButtonElement).click();
      await new Promise((r) => setTimeout(r, 10));
      await fixture.whenStable();
    };
    return { el, tentar, repo, fixture };
  }

  it('mostra a mensagem e "Tentar de novo"; quando a próxima leitura dá certo, a lista aparece', async () => {
    const { el, tentar } = await montarComFalhas(1);
    expect(texto(el.querySelector('[role="alert"]'))).toBe(
      'Não deu para abrir o histórico agora. Seus registros continuam guardados neste celular.',
    );
    expect(el.querySelector('a[href="tel:188"]')).not.toBeNull();
    expect(el.querySelector('section.semana')).toBeNull();

    await tentar();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.querySelectorAll('section.semana')).toHaveLength(1);
  });

  it('na segunda falha seguida, acrescenta "Se continuar, feche e abra o app de novo."', async () => {
    const { el, tentar } = await montarComFalhas(2);
    expect(el.textContent).not.toContain('Se continuar');
    await tentar();
    expect([...el.querySelectorAll('[role="alert"] p')].map((p) => texto(p))).toEqual([
      'Não deu para abrir o histórico agora. Seus registros continuam guardados neste celular.',
      'Se continuar, feche e abra o app de novo.',
    ]);
    expect(el.querySelector('a[href="tel:188"]')).not.toBeNull();
  });

  it('quando "Tentar de novo" dá certo, o foco vai para a primeira semana e a contagem de falhas recomeça', async () => {
    const { el, tentar, repo, fixture } = await montarComFalhas(2);
    await tentar();
    expect(el.textContent).toContain('Se continuar');
    await tentar();
    const primeira = el.querySelector('section.semana h2');
    expect(primeira).not.toBeNull();
    expect(document.activeElement).toBe(primeira);

    // Mais tarde, outra releitura falha: é a primeira falha de novo, sem o complemento.
    repo.observador.error?.(new Error('IndexedDB indisponível'));
    await fixture.whenStable();
    expect(texto(el.querySelector('[role="alert"]'))).toBe(
      'Não deu para abrir o histórico agora. Seus registros continuam guardados neste celular.',
    );
  });
});
