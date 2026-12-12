import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CartaoRepository } from '../../core/dados/cartao-repository';
import { CartaoStore } from '../../core/dados/cartao-store';
import { BancoCartao, IndexedDbCartaoRepository } from '../../core/dados/indexeddb-cartao-repository';
import { Relogio } from '../../core/relogio';
import { DiaLeitura } from './dia-leitura';

class RelogioFalso {
  readonly hoje = signal('2026-10-18');
  agora(): Date {
    return new Date('2026-10-18T21:00:00-03:00');
  }
  instante(): string {
    return this.agora().toISOString();
  }
}

/** Dez dias antes de hoje: fora da janela de edição. */
const ANTIGO = '2026-10-08';
let sequencia = 0;

async function montar(
  preparar: (store: CartaoStore, id: (nome: string) => string) => Promise<void> = () => Promise.resolve(),
) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: CartaoRepository, useValue: new IndexedDbCartaoRepository(new BancoCartao(`leitura-${++sequencia}`)) },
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
  const id = (nome: string) => store.comportamentos().find((c) => c.nome === nome)?.id ?? '';
  await preparar(store, id);
  const fixture = TestBed.createComponent(DiaLeitura);
  fixture.componentRef.setInput('data', ANTIGO);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const texto = () => el.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  return { fixture, el, store, texto };
}

describe('DiaLeitura', () => {
  it('mostra o aviso, as linhas com selo e "agiu", a nota de que os demais contam 0 e o CVV, sem controles de edição', async () => {
    const { el, texto } = await montar(async (store, id) => {
      await store.salvarResposta(ANTIGO, id('Me ferir'), { intensidade: 4, seguiu: false });
      await store.salvarResposta(ANTIGO, id('Gastar demais'), { intensidade: 2, seguiu: true });
    });
    expect(el.querySelector('.cd-aviso')?.textContent?.trim()).toBe('Só para leitura. Dava para editar até 14 out.');
    const linhas = [...el.querySelectorAll('.linha')].map((l) => [
      l.querySelector('cd-selo-intensidade')?.textContent?.trim(),
      l.querySelector('span')?.textContent?.trim(),
    ]);
    expect(linhas).toEqual([
      ['4', 'Me ferir · agiu: Não'],
      ['2', 'Gastar demais · agiu: Sim'],
    ]);
    expect(el.querySelector('cd-selo-intensidade')?.getAttribute('aria-label')).toBe('Intensidade 4');
    expect(texto()).toContain('Os demais contam como 0.');
    expect(el.querySelector('a[href="tel:188"]')?.textContent).toContain('CVV 188');
    // Nada que altere dados: sem botão de marcar, de nota, campo de texto ou busca.
    expect(el.querySelector('input, textarea, [aria-pressed], [role="radio"]')).toBeNull();
    // Só os (?) das habilidades (abrem a explicação) e o "Fechar" da folha da explicação, fechada.
    const botoes = [...el.querySelectorAll('button')].filter((b) => !b.closest('dialog'));
    expect(botoes.every((b) => b.hasAttribute('data-explicar'))).toBe(true);
  });

  it('linha incompleta diz "sem nota", nunca 0', async () => {
    const { el } = await montar(async (store, id) => {
      await store.marcarComportamento(ANTIGO, id('Me ferir'));
    });
    const linha = el.querySelector('.linha');
    expect(linha?.querySelector('cd-selo-intensidade')?.textContent?.trim()).toBe('–');
    expect(linha?.querySelector('span')?.textContent?.trim()).toBe('Me ferir · sem nota');
    expect(linha?.querySelector('cd-selo-intensidade')?.getAttribute('aria-label')).toBe('Sem nota ainda');
  });

  it('"Me matar" 4 mostra o destaque do CVV logo abaixo da linha, com o título de releitura', async () => {
    const { el } = await montar(async (store, id) => {
      await store.salvarResposta(ANTIGO, id('Me matar'), { intensidade: 4, seguiu: false });
    });
    const item = el.querySelector('.linhas li');
    const destaque = item?.querySelector('cd-apoio-destaque');
    expect(destaque).not.toBeNull();
    expect(destaque?.querySelector('b')?.textContent?.trim()).toBe('Reler dias difíceis pode mexer com a gente.');
    expect(destaque?.textContent).toContain('Ligue para o CVV no 188 (24h, gratuito) ou fale com seu terapeuta.');
    expect(destaque?.querySelector('a[href="tel:188"]')?.textContent?.trim()).toBe('Ligar para o 188');
  });

  it('"Me matar" 3 não mostra o destaque; o CVV continua no fim', async () => {
    const { el } = await montar(async (store, id) => {
      await store.salvarResposta(ANTIGO, id('Me matar'), { intensidade: 3, seguiu: false });
    });
    expect(el.querySelector('cd-apoio-destaque')).toBeNull();
    expect(el.lastElementChild?.tagName).toBe('CD-APOIO-CVV');
  });

  it('o CVV fica no fim da página também sem registro e no dia revisado sem marcação', async () => {
    const vazio = await montar();
    expect(vazio.el.lastElementChild?.tagName).toBe('CD-APOIO-CVV');
    expect(vazio.el.lastElementChild?.textContent).toContain('Precisa de apoio agora? CVV 188');
    const concluido = await montar((store) => store.concluirDia(ANTIGO));
    expect(concluido.el.lastElementChild?.tagName).toBe('CD-APOIO-CVV');
  });

  it('dia sem nada: "Sem registro neste dia."; concluído sem nada: "Nada marcado neste dia."', async () => {
    const vazio = await montar();
    expect(vazio.texto()).toContain('Sem registro neste dia.');
    expect(vazio.el.querySelector('h2')).toBeNull();
    expect(vazio.el.querySelector('a[href="tel:188"]')).not.toBeNull();

    const concluido = await montar((store) => store.concluirDia(ANTIGO));
    expect(concluido.texto()).toContain('Nada marcado neste dia.');
    expect(concluido.texto()).not.toContain('Sem registro neste dia.');
    expect(concluido.texto()).toContain('Não respondido');
  });

  it('uso de habilidades não respondido diz "Não respondido"; respondido mostra o rótulo; habilidades agrupadas por módulo', async () => {
    const semH = await montar((store) => store.marcarHabilidadeDoDia(ANTIGO, 'tolerancia.tip', true));
    const uso = () => semH.el.querySelector('.uso')?.textContent?.trim();
    expect(uso()).toBe('Não respondido');
    expect(semH.el.querySelector('cd-lista-habilidades h3')?.textContent?.trim()).toBe('Tolerância ao Mal-estar');
    expect(semH.texto()).toContain('TIP');

    const comH = await montar((store) => store.responderUsoDoDia(ANTIGO, 5));
    expect(comH.el.querySelector('.uso')?.textContent?.trim()).toBe('Tentei, usei, ajudaram');
  });

  it('a anotação aparece em texto puro, com as quebras de linha', async () => {
    const { el } = await montar((store) => store.salvarAnotacao(ANTIGO, 'Primeira linha.\nSegunda linha.'));
    const p = el.querySelector<HTMLElement>('.anotacao');
    expect(p?.textContent).toBe('Primeira linha.\nSegunda linha.');
    expect(p?.tagName).toBe('P');
    expect(getComputedStyle(p as HTMLElement).whiteSpace).toBe('pre-wrap');
  });
});
