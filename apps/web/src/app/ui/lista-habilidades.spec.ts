import { TestBed } from '@angular/core/testing';
import { ListaHabilidades, type AlternarHabilidade } from './lista-habilidades';

async function montar(marcadas: string[], extras: { editavel?: boolean; rotuloDia?: 'hoje' | 'neste dia' } = {}) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(ListaHabilidades);
  fixture.componentRef.setInput('marcadas', marcadas);
  for (const [k, v] of Object.entries(extras)) fixture.componentRef.setInput(k, v);
  const eventos: AlternarHabilidade[] = [];
  fixture.componentInstance.alternar.subscribe((e) => eventos.push(e));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const botoes = (seletor: string) => [...el.querySelectorAll<HTMLButtonElement>(seletor)];
  const achar = (lista: HTMLButtonElement[], ok: (texto: string) => boolean) => {
    const b = lista.find((x) => ok(x.textContent?.trim() ?? ''));
    if (!b) throw new Error('botão não encontrado');
    return b;
  };
  const aba = (nome: string) => achar(botoes('.modulo'), (t) => t.startsWith(nome));
  const chip = (nome: string) => achar(botoes('.habilidade'), (t) => t === nome);
  return { fixture, el, eventos, botoes, aba, chip };
}

describe('cd-lista-habilidades', () => {
  it('mostra as 4 abas, sem aba "Caminho do Meio", e os contadores por módulo', async () => {
    const { botoes, aba } = await montar([
      'atencao-plena.mente-sabia',
      'interpessoal.dear-man',
      'caminho-do-meio.validacao',
    ]);
    // Texto que o leitor de tela lê (sem o número visual, que é aria-hidden).
    const lido = (b: HTMLElement) => {
      const copia = b.cloneNode(true) as HTMLElement;
      copia.querySelectorAll('[aria-hidden="true"]').forEach((x) => x.remove());
      return copia.textContent?.replace(/\s+/g, ' ').trim();
    };
    expect(botoes('.modulo').map(lido)).toEqual([
      'Atenção Plena (1 marcada)',
      'Efetividade Interpessoal (2 marcadas)',
      'Regulação Emocional',
      'Tolerância ao Mal-estar',
    ]);
    expect(aba('Atenção Plena').getAttribute('aria-pressed')).toBe('true');
    expect(aba('Regulação Emocional').getAttribute('aria-pressed')).toBe('false');
  });

  it('na aba Efetividade Interpessoal, mostra a subseção "Caminho do Meio" como h3', async () => {
    const { fixture, el, aba, botoes } = await montar([]);
    aba('Efetividade Interpessoal').click();
    await fixture.whenStable();
    const listas = [...el.querySelectorAll('ul.chips')].map((ul) =>
      [...ul.querySelectorAll('.habilidade')].map((b) => b.textContent?.trim()),
    );
    expect(listas).toEqual([
      ['Clarificando objetivos', 'DEAR MAN', 'GIVE', 'FAST', 'Outra'],
      ['Dialética', 'Validação', 'Autovalidação', 'Aumentar o comportamento', 'Diminuir o comportamento', 'Outra'],
    ]);
    expect(el.querySelector('h3')?.textContent?.trim()).toBe('Caminho do Meio');
    expect(botoes('.habilidade').every((b) => !b.disabled)).toBe(true);
  });

  it('marca siglas com lang="en" e chips com aria-pressed e ✓', async () => {
    const { fixture, aba, chip, eventos } = await montar(['interpessoal.dear-man']);
    aba('Efetividade Interpessoal').click();
    await fixture.whenStable();
    expect(chip('DEAR MAN').getAttribute('aria-pressed')).toBe('true');
    expect(chip('DEAR MAN').querySelector('cd-icone')).not.toBeNull();
    expect(chip('DEAR MAN').querySelector('[lang="en"]')?.textContent).toBe('DEAR MAN');
    expect(chip('Clarificando objetivos').querySelector('[lang]')).toBeNull();
    expect(chip('GIVE').getAttribute('aria-pressed')).toBe('false');

    chip('GIVE').click();
    chip('DEAR MAN').click();
    expect(eventos).toEqual([
      { id: 'interpessoal.give', marcada: true },
      { id: 'interpessoal.dear-man', marcada: false },
    ]);
  });

  it('"Marcadas hoje" na ordem do catálogo, com "Outra (Caminho do Meio)" e ✕ "Desmarcar {nome}"', async () => {
    const { el, botoes, eventos } = await montar(['tolerancia.tip', 'caminho-do-meio.outra', 'interpessoal.dear']);
    expect(el.querySelector('.marcadas__titulo')?.textContent?.trim()).toBe('Marcadas hoje (3)');
    const desmarcar = botoes('[data-desmarcar]');
    expect(desmarcar.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Desmarcar DEAR MAN',
      'Desmarcar Outra (Caminho do Meio)',
      'Desmarcar TIP',
    ]);
    desmarcar[1].click();
    expect(eventos).toEqual([{ id: 'caminho-do-meio.outra', marcada: false }]);
  });

  it('sem nenhuma marcada, não mostra "Marcadas"; em outro dia diz "neste dia"', async () => {
    expect((await montar([])).el.querySelector('.marcadas')).toBeNull();
    const { el } = await montar(['tolerancia.tip'], { rotuloDia: 'neste dia' });
    expect(el.querySelector('.marcadas__titulo')?.textContent?.trim()).toBe('Marcadas neste dia (1)');
  });

  it('ao desmarcar por "Marcadas", o foco vai ao próximo marcado e, sem nenhum, ao início do bloco', async () => {
    const r = await montar(['atencao-plena.observe', 'tolerancia.tip']);
    document.body.appendChild(r.el);
    r.botoes('[data-desmarcar]')[0].click();
    r.fixture.componentRef.setInput('marcadas', ['tolerancia.tip']);
    await r.fixture.whenStable();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Desmarcar TIP');

    r.botoes('[data-desmarcar]')[0].click();
    r.fixture.componentRef.setInput('marcadas', []);
    await r.fixture.whenStable();
    expect(document.activeElement?.textContent?.trim()).toBe('Atenção Plena');
    r.el.remove();
  });

  it('somente leitura: só as marcadas, por módulo, ou a frase de nenhuma', async () => {
    const { el } = await montar(['tolerancia.tip', 'atencao-plena.mente-sabia'], { editavel: false });
    expect(el.querySelector('.modulos')).toBeNull();
    expect([...el.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([
      'Atenção Plena',
      'Tolerância ao Mal-estar',
    ]);
    expect((await montar([], { editavel: false })).el.textContent).toContain('Nenhuma habilidade marcada neste dia.');
  });
});
