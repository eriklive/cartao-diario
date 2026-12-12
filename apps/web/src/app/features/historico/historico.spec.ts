import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CartaoRepository } from '../../core/dados/cartao-repository';
import { CartaoStore } from '../../core/dados/cartao-store';
import { BancoCartao, IndexedDbCartaoRepository } from '../../core/dados/indexeddb-cartao-repository';
import { Relogio } from '../../core/relogio';
import { HistoricoPagina, textoHabilidades } from './historico';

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
