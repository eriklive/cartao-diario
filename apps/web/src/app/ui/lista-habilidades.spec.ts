import { TestBed } from '@angular/core/testing';

// jsdom não implementa showModal/close do <dialog>.
const proto = HTMLDialogElement.prototype as HTMLDialogElement & Record<string, unknown>;
proto.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
proto.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open');
};
import { ATRASO_CONTAGEM_MS, ListaHabilidades, textoContagemBusca, type AlternarHabilidade } from './lista-habilidades';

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

  it('o título de "Marcadas" tem id próprio por instância, ligado à lista', async () => {
    const a = (await montar(['tolerancia.tip'])).el;
    const b = (await montar(['tolerancia.tip'])).el;
    const id = (el: HTMLElement) => el.querySelector('.marcadas__titulo')?.id;
    expect(id(a)).toBeTruthy();
    expect(id(a)).not.toBe(id(b));
    expect(a.querySelector('.marcadas ul')?.getAttribute('aria-labelledby')).toBe(id(a));
  });

  it('sem nenhuma marcada, não mostra "Marcadas"; em outro dia diz "neste dia"', async () => {
    expect((await montar([])).el.querySelector('.marcadas')).toBeNull();
    const { el } = await montar(['tolerancia.tip'], { rotuloDia: 'neste dia' });
    expect(el.querySelector('.marcadas__titulo')?.textContent?.trim()).toBe('Marcadas neste dia (1)');
  });

  it('ao desmarcar por "Marcadas", o foco vai ao próximo marcado e, sem nenhum, ao campo de busca', async () => {
    const r = await montar(['atencao-plena.observe', 'tolerancia.tip']);
    document.body.appendChild(r.el);
    r.botoes('[data-desmarcar]')[0].click();
    r.fixture.componentRef.setInput('marcadas', ['tolerancia.tip']);
    await r.fixture.whenStable();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Desmarcar TIP');

    r.botoes('[data-desmarcar]')[0].click();
    r.fixture.componentRef.setInput('marcadas', []);
    await r.fixture.whenStable();
    expect(document.activeElement?.getAttribute('type')).toBe('search');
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

  describe('busca', () => {
    async function buscar(r: Awaited<ReturnType<typeof montar>>, texto: string) {
      const campo = r.el.querySelector<HTMLInputElement>('input[type="search"]');
      if (!campo) throw new Error('sem campo');
      campo.value = texto;
      campo.dispatchEvent(new Event('input'));
      await r.fixture.whenStable();
      return campo;
    }
    const descricao = (el: HTMLElement, botao: HTMLElement) =>
      (botao.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => el.querySelector(`[id="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim())
        .join(' | ');

    const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
    const resultado = (r: Awaited<ReturnType<typeof montar>>, nome: string) => {
      const b = r
        .botoes('.resultados .habilidade')
        .find((x) => x.querySelector('.habilidade__textos > span')?.textContent?.trim() === nome);
      if (!b) throw new Error(`resultado ${nome} não encontrado`);
      return b;
    };

    it('campo com rótulo visível, placeholder e atributos de teclado', async () => {
      const { el } = await montar([]);
      const campo = el.querySelector<HTMLInputElement>('input[type="search"]');
      expect(el.querySelector(`label[for="${campo?.id}"]`)?.textContent?.trim()).toBe('Buscar habilidade');
      expect(campo?.placeholder).toBe('Pelo nome que você usa');
      expect(campo?.getAttribute('enterkeyhint')).toBe('search');
      expect(campo?.getAttribute('autocomplete')).toBe('off');
      expect(campo?.getAttribute('autocapitalize')).toBe('off');
      expect(campo?.getAttribute('spellcheck')).toBe('false');
      expect(el.querySelector('[aria-label="Limpar busca"]')).toBeNull();
    });

    it('com texto, as abas somem e o resultado mostra apelido e módulo pelo aria-describedby', async () => {
      const r = await montar([]);
      await buscar(r, 'atenção aos pensamentos');
      expect(r.el.querySelector('.modulos')).toBeNull();
      const resultados = r.botoes('.resultados .habilidade');
      expect(resultados).toHaveLength(1);
      expect(resultado(r, 'Mindfulness dos pensamentos')).toBeTruthy();
      expect(descricao(r.el, resultados[0])).toBe(
        'Também chamada de: Atenção aos pensamentos | Tolerância ao Mal-estar',
      );
    });

    it('nome em inglês e Caminho do Meio na linha do módulo', async () => {
      const r = await montar([]);
      await buscar(r, 'cope ahead');
      expect(descricao(r.el, resultado(r, 'Antecipação'))).toBe('Em inglês: Cope ahead | Regulação Emocional');
      expect(r.el.querySelector('.resultados [lang="en"]')?.textContent).toBe('Cope ahead');
      await buscar(r, 'REFORCO');
      expect(descricao(r.el, resultado(r, 'Aumentar o comportamento'))).toBe(
        'Também chamada de: Reforço comportamental | Efetividade Interpessoal · Caminho do Meio',
      );
      await buscar(r, 'dear');
      expect(r.botoes('.resultados .habilidade').map((b) => b.querySelector('[lang]')?.textContent)).toEqual([
        'DEAR MAN',
      ]);
      expect(descricao(r.el, resultado(r, 'DEAR MAN'))).toBe('Efetividade Interpessoal');
    });

    it('a contagem sai num aria-live separado da lista, 400 ms depois da última tecla', async () => {
      const r = await montar([]);
      const viva = r.el.querySelector('[aria-live="polite"]');
      expect(viva?.closest('.resultados')).toBeNull();
      await buscar(r, 'aten');
      await buscar(r, 'atenção aos pensamentos');
      expect(viva?.textContent?.trim()).toBe('');
      await esperar(ATRASO_CONTAGEM_MS + 50);
      await r.fixture.whenStable();
      expect(viva?.textContent?.trim()).toBe('1 habilidade encontrada');
      expect(r.el.querySelector('.resultados [aria-live]')).toBeNull();
    });

    it('textos da contagem', () => {
      expect(textoContagemBusca(0)).toBe('Nenhuma habilidade encontrada');
      expect(textoContagemBusca(1)).toBe('1 habilidade encontrada');
      expect(textoContagemBusca(3)).toBe('3 habilidades encontradas');
    });

    it('marcar não limpa a busca, e as marcadas que não batem continuam em "Marcadas"', async () => {
      const r = await montar(['tolerancia.tip']);
      const campo = await buscar(r, 'dear');
      resultado(r, 'DEAR MAN').click();
      expect(r.eventos).toEqual([{ id: 'interpessoal.dear-man', marcada: true }]);
      expect(campo.value).toBe('dear');
      expect(r.el.querySelector('.marcadas__titulo')?.textContent?.trim()).toBe('Marcadas hoje (1)');
      r.botoes('[data-desmarcar]')[0].click();
      expect(r.eventos.at(-1)).toEqual({ id: 'tolerancia.tip', marcada: false });
    });

    it('sem resultado: cartão com o texto e "Limpar busca" devolve as abas na aba anterior e o foco ao campo', async () => {
      const r = await montar([]);
      document.body.appendChild(r.el);
      r.aba('Regulação Emocional').click();
      await r.fixture.whenStable();
      const campo = await buscar(r, 'respiração quadrada');
      await esperar(ATRASO_CONTAGEM_MS + 50);
      await r.fixture.whenStable();
      expect(r.el.querySelector('[aria-live]')?.textContent?.trim()).toBe('Nenhuma habilidade encontrada');
      expect(r.el.querySelector('.sem-resultado')?.textContent).toContain(
        'Não achamos “respiração quadrada” no catálogo. Se é algo que você praticou, dá para marcar “Outra” no módulo que combinou com sua terapeuta.',
      );
      r.botoes('.sem-resultado button')[0].click();
      await r.fixture.whenStable();
      expect(campo.value).toBe('');
      expect(document.activeElement).toBe(campo);
      expect(r.aba('Regulação Emocional').getAttribute('aria-pressed')).toBe('true');
      expect(r.el.querySelector('[aria-live]')?.textContent?.trim()).toBe('');
      r.el.remove();
    });

    it('o ✕ e o Esc limpam a busca', async () => {
      const r = await montar([]);
      document.body.appendChild(r.el);
      const campo = await buscar(r, 'tip');
      r.botoes('[aria-label="Limpar busca"]')[0].click();
      await r.fixture.whenStable();
      expect(campo.value).toBe('');
      expect(r.el.querySelector('.modulos')).not.toBeNull();
      expect(document.activeElement).toBe(campo);

      await buscar(r, 'tip');
      campo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await r.fixture.whenStable();
      expect(campo.value).toBe('');
      expect(r.el.querySelector('.modulos')).not.toBeNull();
      r.el.remove();
    });

    it('"Outra" só aparece quando o texto bate com "outra"', async () => {
      const r = await montar([]);
      await buscar(r, 'o');
      expect(r.botoes('.resultados .habilidade').some((b) => b.textContent?.includes('Outra'))).toBe(false);
      await buscar(r, 'outra');
      expect(r.botoes('.resultados .habilidade')).toHaveLength(5);
    });
  });

  describe('(?) da explicação', () => {
    const explicar = (el: HTMLElement, nome: string) =>
      el.querySelector<HTMLButtonElement>(`button[aria-label="O que é ${nome}?"]`);

    it('aparece só onde há explicação, com aria-label próprio, fora do botão de marcar e com espaço reservado', async () => {
      const { fixture, el, aba, chip } = await montar([]);
      expect(el.textContent).toContain('Não lembra o que é? Toque no (?) ao lado do nome.');
      aba('Tolerância ao Mal-estar').click();
      await fixture.whenStable();
      const tip = explicar(el, 'TIP');
      expect(tip).not.toBeNull();
      expect(tip?.classList).toContain('cd-botao-icone');
      expect(tip?.closest('.habilidade')).toBeNull();
      expect(tip?.closest('fieldset')).toBeNull();
      expect(tip?.parentElement).toBe(chip('TIP').parentElement);

      const outra = chip('Outra').parentElement;
      expect(outra?.querySelector('[data-explicar]')).toBeNull();
      expect(outra?.querySelector('.explicar--vazio')).not.toBeNull();
      // Todos os chips do módulo têm o mesmo número de colunas: marcar, divisor, (?) ou espaço.
      for (const item of el.querySelectorAll('ul.chips .item')) expect(item.children).toHaveLength(3);
    });

    it('abrir mostra a explicação na folha sem emitir "alternar"; fechar também não', async () => {
      const { fixture, el, aba, eventos } = await montar(['tolerancia.tip']);
      aba('Tolerância ao Mal-estar').click();
      await fixture.whenStable();
      explicar(el, 'TIP')?.focus();
      explicar(el, 'TIP')?.click();
      await fixture.whenStable();
      const dialogo = el.querySelector('dialog');
      expect(dialogo?.hasAttribute('open')).toBe(true);
      expect(dialogo?.getAttribute('aria-labelledby')).toBe('explicacao-titulo-tolerancia-tip');
      expect(dialogo?.querySelector('h2')?.textContent?.trim()).toBe('TIP');
      expect(document.activeElement?.id).toBe('explicacao-titulo-tolerancia-tip');

      // Toque duplo: uma folha só.
      explicar(el, 'TIP')?.click();
      await fixture.whenStable();
      expect(el.querySelectorAll('dialog[open]')).toHaveLength(1);

      [...(dialogo?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.trim() === 'Fechar')?.click();
      await fixture.whenStable();
      expect(dialogo?.hasAttribute('open')).toBe(false);
      expect(document.activeElement).toBe(explicar(el, 'TIP'));
      expect(eventos).toEqual([]);
    });

    it('nos resultados da busca também há (?)', async () => {
      const { fixture, el } = await montar([]);
      const campo = el.querySelector<HTMLInputElement>('input[type="search"]');
      if (!campo) throw new Error('sem campo');
      campo.value = 'tip';
      campo.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(explicar(el, 'TIP')?.closest('.resultados')).not.toBeNull();
    });

    it('com editavel=false o (?) continua ativo e abre a explicação', async () => {
      const { fixture, el, eventos } = await montar(['tolerancia.tip', 'atencao-plena.outra'], { editavel: false });
      const tip = explicar(el, 'TIP');
      expect(tip?.disabled).toBe(false);
      expect(el.querySelectorAll('[data-explicar]')).toHaveLength(1);
      tip?.click();
      await fixture.whenStable();
      expect(el.querySelector('dialog')?.hasAttribute('open')).toBe(true);
      expect(eventos).toEqual([]);
    });
  });
});
