import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { Router, provideRouter } from '@angular/router';
import { CartaoRepository } from '../../core/dados/cartao-repository';
import { CartaoStore } from '../../core/dados/cartao-store';
import { BancoCartao, IndexedDbCartaoRepository } from '../../core/dados/indexeddb-cartao-repository';
import { Relogio } from '../../core/relogio';
import { Avisos } from '../../ui/avisos';
import { PosicaoHistorico } from '../historico/posicao-historico';
import {
  AVISO_SAIU_DA_JANELA,
  DURACAO_AVISO_APAGADA_MS,
  DiaPagina,
  LIMITE_ESPERA_SAIDA_MS,
  anuncioDoDia,
  contagemDoRodape,
  mensagemDeConclusao,
  textoDoEstado,
} from './dia';
import { GravacaoDoDia } from './gravacao-do-dia';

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

async function montar(entradas: Record<string, string> = {}) {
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
  for (const [nome, valor] of Object.entries(entradas)) fixture.componentRef.setInput(nome, valor);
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
    // Dia editável: o título é o de hoje, não o de releitura.
    expect(el.querySelector('cd-apoio-destaque b')?.textContent?.trim()).toBe(
      'Você não precisa passar por isso sozinho(a).',
    );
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

describe('DiaPagina (novo comportamento-alvo)', () => {
  const folha = (el: HTMLElement) =>
    [...el.querySelectorAll('dialog')].find((d) => d.textContent?.includes('Novo comportamento-alvo')) ?? null;
  const botaoNovo = (el: HTMLElement) =>
    [...el.querySelectorAll<HTMLButtonElement>('button.novo')].find((b) =>
      b.textContent?.includes('Novo comportamento-alvo'),
    );
  const preencher = async (el: HTMLElement, nome: string) => {
    const campo = folha(el)?.querySelector('input') as HTMLInputElement;
    campo.value = nome;
    campo.dispatchEvent(new Event('input'));
  };
  const adicionar = (el: HTMLElement) =>
    [...(folha(el)?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.trim() === 'Adicionar') as
      | HTMLButtonElement
      | undefined;

  it('o botão abre a folha com título, campo descrito pela ajuda e Cancelar / Adicionar', async () => {
    const { el, tocar } = await montar();
    expect(folha(el)?.hasAttribute('open')).toBe(false);
    await tocar(botaoNovo(el) as HTMLButtonElement);

    const f = folha(el);
    expect(f?.hasAttribute('open')).toBe(true);
    expect(f?.getAttribute('aria-labelledby')).toBe('titulo-novo-alvo');
    const campo = f?.querySelector('input') as HTMLInputElement;
    expect(campo.getAttribute('placeholder')).toBe('Como você chama esse comportamento?');
    expect(campo.getAttribute('aria-labelledby')).toBe('titulo-novo-alvo');
    expect(f?.querySelector('#' + campo.getAttribute('aria-describedby'))?.textContent?.trim()).toBe(
      'Ele aparece a partir deste dia.',
    );
    expect([...(f?.querySelectorAll('button') ?? [])].map((b) => b.textContent?.trim())).toEqual([
      'Cancelar',
      'Adicionar',
    ]);
  });

  it('adicionar cria o alvo marcado sem nota no dia, fecha a folha e foca o grupo "Impulso" da linha nova', async () => {
    const { el, store, id, linha, tocar } = await montar();
    await tocar(botaoNovo(el) as HTMLButtonElement);
    await preencher(el, 'Isolar-me');
    await tocar(adicionar(el) as HTMLButtonElement);
    await new Promise((r) => setTimeout(r, 30));

    expect(folha(el)?.hasAttribute('open')).toBe(false);
    const c = store.comportamento(id('Isolar-me'));
    expect(c).toMatchObject({ tipo: 'alvo', ativoDesde: DATA });
    expect(store.registro(DATA, id('Isolar-me'))).toMatchObject({ intensidade: null, seguiu: null });
    const grupo = linha('Isolar-me').querySelector('fieldset[aria-label="Impulso de Isolar-me, de 0 a 5"]');
    expect(grupo).not.toBeNull();
    expect(document.activeElement).toBe(grupo);
  });

  it('nome repetido ou vazio: erro abaixo do campo e a folha continua aberta', async () => {
    const { fixture, el, store, tocar } = await montar();
    await tocar(botaoNovo(el) as HTMLButtonElement);
    const total = store.comportamentos().length;

    await tocar(adicionar(el) as HTMLButtonElement);
    const campo = folha(el)?.querySelector('input') as HTMLInputElement;
    expect(folha(el)?.hasAttribute('open')).toBe(true);
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    expect(folha(el)?.querySelector('#erro-novo-alvo')?.textContent?.trim()).toBeTruthy();
    expect(campo.getAttribute('aria-describedby')).toBe('erro-novo-alvo');

    await preencher(el, 'gastar demais');
    await fixture.whenStable();
    expect(campo.getAttribute('aria-invalid')).toBe('false');
    await tocar(adicionar(el) as HTMLButtonElement);
    expect(folha(el)?.hasAttribute('open')).toBe(true);
    expect(folha(el)?.querySelector('#erro-novo-alvo')?.textContent).toContain('Já existe');
    expect(store.comportamentos().length).toBe(total);
  });

  it('Cancelar fecha só a folha, sem criar nada', async () => {
    const { el, store, tocar } = await montar();
    await tocar(botaoNovo(el) as HTMLButtonElement);
    await preencher(el, 'Isolar-me');
    const cancelar = [...(folha(el)?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent?.trim() === 'Cancelar',
    ) as HTMLButtonElement;
    const total = store.comportamentos().length;
    await tocar(cancelar);
    expect(folha(el)?.hasAttribute('open')).toBe(false);
    expect(store.comportamentos().length).toBe(total);
    // Reabrir começa do campo vazio.
    await tocar(botaoNovo(el) as HTMLButtonElement);
    expect((folha(el)?.querySelector('input') as HTMLInputElement).value).toBe('');
  });

  it('com 7 alvos ativos, o botão vira o texto do limite e ?novo=1 não abre a folha', async () => {
    const { fixture, el, store } = await montar();
    for (let i = 1; i <= 6; i++) await store.criarAlvo(`Alvo ${i}`, DATA);
    await fixture.whenStable();
    expect(botaoNovo(el)).toBeUndefined();
    expect(el.textContent).toContain('Você já tem 7 comportamentos-alvo. Para trocar, use Gerenciar.');
    // Sem o botão, o foco de volta da folha cai no texto do limite, que aceita foco.
    const alvo = fixture.componentInstance['focoDeVoltaNovo']();
    expect(alvo?.id).toBe('limite-alvos');
    alvo?.focus();
    expect(document.activeElement).toBe(alvo);
  });

  it('?novo=1 abre a folha ao entrar na página', async () => {
    const { fixture, el } = await montar({ novo: '1' });
    await new Promise((r) => setTimeout(r, 30));
    await fixture.whenStable();
    expect(folha(el)?.hasAttribute('open')).toBe(true);
  });
});

describe('conclusão do dia', () => {
  it('sem incompletas: "Dia registrado." hoje e o dia abreviado num dia anterior', () => {
    expect(mensagemDeConclusao('2026-10-18', '2026-10-18', 0)).toBe('Dia registrado.');
    expect(mensagemDeConclusao('2026-10-17', '2026-10-18', 0)).toBe('Sáb, 17 out registrado.');
  });

  it('com incompletas: quantas faltam e até quando dá para completar (data + 6 dias)', () => {
    expect(mensagemDeConclusao('2026-10-18', '2026-10-18', 1)).toBe(
      'Dia registrado. Falta a nota de 1 comportamento, dá para completar até sáb, 24 out.',
    );
    expect(mensagemDeConclusao('2026-12-08', '2026-12-10', 2)).toBe(
      'Dia registrado. Falta a nota de 2 comportamentos, dá para completar até seg, 14 dez.',
    );
  });

  it('na tela: o aviso de dia anterior mostra a data limite real', async () => {
    const { fixture, el } = await montar();
    fixture.componentRef.setInput('data', '2026-10-15');
    await fixture.whenStable();
    expect(el.querySelector('.passado')?.textContent?.trim()).toBe(
      'Você está editando um dia anterior. Dá para editar até qua, 21 out.',
    );
  });
});

describe('rodapé da página do dia', () => {
  it('conta marcados e habilidades com a microcopy da UX', () => {
    expect(contagemDoRodape(0, 0)).toBe('Nada marcado');
    expect(contagemDoRodape(1, 0)).toBe('1 marcado');
    expect(contagemDoRodape(2, 3)).toBe('2 marcados · 3 habilidades');
    expect(contagemDoRodape(0, 1)).toBe('Nada marcado · 1 habilidade');
  });

  it('mostra o estado da gravação', () => {
    expect(textoDoEstado('ocioso')).toBe('Salvo neste celular');
    expect(textoDoEstado('salvo')).toBe('Salvo neste celular');
    expect(textoDoEstado('salvando')).toBe('Salvando…');
    expect(textoDoEstado('erro')).toBe('Não foi salvo');
  });

  it('na tela: "Nada marcado", depois a contagem; o estado não fica numa região anunciada', async () => {
    const { el, marca, tocar } = await montar();
    const rodape = () => el.querySelector('.cd-rodape') as HTMLElement;
    expect(rodape().querySelector('.contagem__total')?.textContent?.trim()).toBe('Nada marcado');
    expect(rodape().querySelector('.estado')?.textContent?.trim()).toBe('Salvo neste celular');

    await tocar(marca('Me ferir'));
    expect(rodape().querySelector('.contagem__total')?.textContent?.trim()).toBe('1 marcado');
    expect(rodape().querySelector('.estado')?.textContent?.trim()).toBe('Salvo neste celular');
    expect(rodape().querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull();
  });
});

describe('DiaPagina (anotação do dia)', () => {
  const campo = (el: HTMLElement) => el.querySelector<HTMLTextAreaElement>('#campo-anotacao') as HTMLTextAreaElement;
  const esperar = async (fixture: { whenStable(): Promise<unknown> }, ms = 30) => {
    await new Promise((r) => setTimeout(r, ms));
    await fixture.whenStable();
  };
  const digitar = (c: HTMLTextAreaElement, texto: string) => {
    c.value = texto;
    c.dispatchEvent(new Event('input'));
  };

  it('tem rótulo visível, ajuda de privacidade descrita e limite de 4.000', async () => {
    const { el } = await montar();
    const c = campo(el);
    expect(el.querySelector('label[for="campo-anotacao"]')?.textContent?.trim()).toBe('Anotação do dia');
    expect(c.getAttribute('placeholder')).toBe('Como foi o seu dia? Escreva só se quiser.');
    expect(c.getAttribute('maxlength')).toBe('4000');
    expect(c.getAttribute('aria-describedby')).toBe('ajuda-anotacao');
    expect(el.querySelector('#ajuda-anotacao')?.textContent?.trim()).toBe(
      'Fica só neste celular. Não vai no PDF, a não ser que você escolha incluir em Exportar.',
    );
  });

  it('digitar grava; sair do campo grava na hora', async () => {
    const { fixture, el, store } = await montar();
    const c = campo(el);
    c.focus();
    digitar(c, 'Dia difícil.');
    c.blur();
    await esperar(fixture);
    expect(store.indice().diasPorData.get(DATA)?.anotacao).toBe('Dia difícil.');
  });

  it('o contador aparece só a partir de 3.600 caracteres e entra na descrição', async () => {
    const { fixture, el } = await montar();
    const c = campo(el);
    c.focus();
    digitar(c, 'a'.repeat(3599));
    await fixture.whenStable();
    expect(el.querySelector('#contador-anotacao')).toBeNull();

    digitar(c, 'a'.repeat(3820));
    await fixture.whenStable();
    expect(el.querySelector('#contador-anotacao')?.textContent?.trim()).toBe('3.820 de 4.000 caracteres');
    expect(c.getAttribute('aria-describedby')).toBe('ajuda-anotacao contador-anotacao');
    c.blur();
    await esperar(fixture);
  });

  it('apagar tudo mostra "Anotação apagada." com Desfazer, que devolve o texto e o foco', async () => {
    const { fixture, el, store } = await montar();
    const avisos = TestBed.inject(Avisos);
    const c = campo(el);
    c.focus();
    digitar(c, 'Uma linha.');
    await fixture.whenStable();
    expect(avisos.lista()).toEqual([]);

    digitar(c, 'Uma');
    digitar(c, '');
    await fixture.whenStable();
    const aviso = avisos.lista().find((a) => a.texto === 'Anotação apagada.');
    expect(aviso?.acoes.map((a) => a.rotulo)).toEqual(['Desfazer']);

    c.blur();
    aviso?.acoes[0].executar();
    await esperar(fixture);
    expect(campo(el).value).toBe('Uma');
    expect(document.activeElement).toBe(campo(el));
    campo(el).blur();
    await esperar(fixture);
    expect(store.indice().diasPorData.get(DATA)?.anotacao).toBe('Uma');
  });

  it('o aviso de desfazer some quando a pessoa volta a digitar; apagar só uma parte não avisa', async () => {
    const { fixture, el } = await montar();
    const avisos = TestBed.inject(Avisos);
    const c = campo(el);
    c.focus();
    digitar(c, 'Texto');
    digitar(c, 'Tex');
    expect(avisos.lista()).toEqual([]);
    digitar(c, '');
    expect(avisos.lista().map((a) => a.texto)).toEqual(['Anotação apagada.']);
    digitar(c, 'N');
    expect(avisos.lista()).toEqual([]);
    c.blur();
    await esperar(fixture);
  });

  it('com o campo em foco, uma gravação de outra aba não sobrescreve o texto; ao sair, vale a última gravação', async () => {
    const { fixture, el, store } = await montar();
    const c = campo(el);
    c.focus();
    await fixture.whenStable();
    // Outra aba grava (aqui, direto pelo store: o efeito no índice é o mesmo do BroadcastChannel).
    await store.salvarAnotacao(DATA, 'Escrito na outra aba');
    await fixture.whenStable();
    expect(campo(el).value).toBe('');

    c.blur();
    await esperar(fixture);
    expect(campo(el).value).toBe('Escrito na outra aba');
  });

  it('o rodapé deixa de ser fixo com o foco na anotação', async () => {
    const { fixture, el } = await montar();
    const rodape = () => el.querySelector('.cd-rodape') as HTMLElement;
    expect(rodape().classList).not.toContain('rodape--solto');
    campo(el).focus();
    await fixture.whenStable();
    expect(rodape().classList).toContain('rodape--solto');
    campo(el).blur();
    await esperar(fixture);
    expect(rodape().classList).not.toContain('rodape--solto');
  });

  it('falha ao gravar: "Não foi salvo", aviso fixo com Tentar de novo e Copiar, texto fica; tentar de novo resolve', async () => {
    const { fixture, el, store } = await montar();
    const avisos = TestBed.inject(Avisos);
    const falhar = vi.spyOn(store, 'salvarAnotacao').mockRejectedValue(new Error('cheio'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const c = campo(el);
    c.focus();
    digitar(c, 'Não pode sumir');
    c.blur();
    await esperar(fixture);

    expect(el.querySelector('.estado')?.textContent?.trim()).toBe('Não foi salvo');
    expect(el.querySelector('.estado--erro cd-icone')).not.toBeNull();
    expect(campo(el).value).toBe('Não pode sumir');
    const alerta = avisos.lista().find((a) => a.fixo);
    expect(alerta?.texto).toBe('Não deu para salvar neste celular. O que você escreveu continua aqui.');
    expect(alerta?.tipo).toBe('erro');
    expect(alerta?.acoes.map((a) => a.rotulo)).toEqual(['Tentar de novo', 'Copiar anotação']);

    falhar.mockRestore();
    alerta?.acoes[0].executar();
    await esperar(fixture);
    expect(store.indice().diasPorData.get(DATA)?.anotacao).toBe('Não pode sumir');
    expect(el.querySelector('.estado')?.textContent?.trim()).toBe('Salvo neste celular');
    expect(avisos.lista().some((a) => a.fixo)).toBe(false);
  });

  it('falha num toque sem anotação: o aviso não oferece copiar', async () => {
    const { fixture, store, marca, tocar } = await montar();
    const avisos = TestBed.inject(Avisos);
    vi.spyOn(store, 'marcarComportamento').mockRejectedValue(new Error('cheio'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await tocar(marca('Me ferir'));
    await fixture.whenStable();
    expect(
      avisos
        .lista()
        .find((a) => a.fixo)
        ?.acoes.map((a) => a.rotulo),
    ).toEqual(['Tentar de novo']);
  });

  it('com a falha continuando, o aviso fixo não é recriado; só ganha "Copiar anotação" quando há texto', async () => {
    const { fixture, el, store, marca, tocar } = await montar();
    const avisos = TestBed.inject(Avisos);
    vi.spyOn(store, 'marcarComportamento').mockRejectedValue(new Error('cheio'));
    vi.spyOn(store, 'salvarAnotacao').mockRejectedValue(new Error('cheio'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await tocar(marca('Me ferir'));
    await fixture.whenStable();
    const fixos = () => avisos.lista().filter((a) => a.fixo);
    expect(fixos().map((a) => a.acoes.map((x) => x.rotulo))).toEqual([['Tentar de novo']]);
    const id = fixos()[0].id;

    const c = campo(el);
    c.focus();
    digitar(c, 'Primeira pausa');
    c.blur();
    await esperar(fixture);
    expect(fixos().map((a) => a.id)).toEqual([id]);
    expect(fixos()[0].acoes.map((x) => x.rotulo)).toEqual(['Tentar de novo', 'Copiar anotação']);
    const acoes = fixos()[0].acoes;

    c.focus();
    digitar(c, 'Segunda pausa');
    c.blur();
    await esperar(fixture);
    expect(fixos().map((a) => a.id)).toEqual([id]);
    expect(fixos()[0].acoes).toBe(acoes);
  });

  it('"Anotação apagada." some sozinho depois de alguns segundos', async () => {
    const { el } = await montar();
    const avisos = TestBed.inject(Avisos);
    const info = vi.spyOn(avisos, 'info');
    const c = campo(el);
    c.focus();
    digitar(c, 'Texto');
    digitar(c, '');
    expect(info).toHaveBeenCalledWith('Anotação apagada.', expect.objectContaining({ rotulo: 'Desfazer' }), 10_000);
    expect(DURACAO_AVISO_APAGADA_MS).toBe(10_000);
    c.blur();
  });

  it('se a gravação pendente não termina, sair não trava: passado o limite, pergunta "Sair sem salvar?"', async () => {
    const { fixture, el } = await montar();
    const gravacao = fixture.debugElement.injector.get(GravacaoDoDia);
    vi.spyOn(gravacao, 'descarregar').mockReturnValue(new Promise<void>(() => undefined));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const pagina = fixture.componentInstance;
      let resposta: boolean | undefined;
      void pagina.podeSair().then((r) => (resposta = r));
      await vi.advanceTimersByTimeAsync(LIMITE_ESPERA_SAIDA_MS - 1);
      expect(fixture.componentInstance['confirmandoSaida']()).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(fixture.componentInstance['confirmandoSaida']()).toBe(true);
      vi.useRealTimers();
      await fixture.whenStable();
      const dialogo = [...el.querySelectorAll('dialog')].find((d) => d.textContent?.includes('Sair sem salvar?'));
      expect(dialogo?.hasAttribute('open')).toBe(true);
      pagina.responderSaida(true);
      await new Promise((r) => setTimeout(r));
      expect(resposta).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('se a gravação pendurada termina bem depois do limite, o diálogo fecha e a saída segue', async () => {
    const { fixture } = await montar();
    const gravacao = fixture.debugElement.injector.get(GravacaoDoDia);
    let terminar!: () => void;
    vi.spyOn(gravacao, 'descarregar').mockReturnValue(new Promise<void>((r) => (terminar = r)));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const pagina = fixture.componentInstance;
      let resposta: boolean | undefined;
      void pagina.podeSair().then((r) => (resposta = r));
      await vi.advanceTimersByTimeAsync(LIMITE_ESPERA_SAIDA_MS);
      expect(pagina['confirmandoSaida']()).toBe(true);
      expect(resposta).toBeUndefined();

      terminar();
      await vi.advanceTimersByTimeAsync(0);
      expect(pagina['confirmandoSaida']()).toBe(false);
      expect(resposta).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sair com falha pendente pergunta "Sair sem salvar?"; Ficar mantém, Sair libera', async () => {
    const { fixture, el, store } = await montar();
    vi.spyOn(store, 'salvarAnotacao').mockRejectedValue(new Error('cheio'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const pagina = fixture.componentInstance;
    expect(await pagina.podeSair()).toBe(true);

    const c = campo(el);
    c.focus();
    digitar(c, 'Texto');
    c.blur();
    await esperar(fixture);

    const dialogo = () =>
      [...el.querySelectorAll('dialog')].find((d) => d.textContent?.includes('Sair sem salvar?')) as HTMLDialogElement;
    const ficar = pagina.podeSair();
    await esperar(fixture);
    expect(dialogo().hasAttribute('open')).toBe(true);
    expect(dialogo().textContent).toContain('O que não foi salvo vai se perder. Se quiser, copie a anotação antes.');
    [...dialogo().querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Ficar')?.click();
    expect(await ficar).toBe(false);
    await fixture.whenStable();
    expect(dialogo().hasAttribute('open')).toBe(false);

    const sair = pagina.podeSair();
    await esperar(fixture);
    [...dialogo().querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Sair')?.click();
    expect(await sair).toBe(true);
  });
});

describe('DiaPagina (modo leitura)', () => {
  const esperar = async (fixture: { whenStable(): Promise<unknown> }, ms = 30) => {
    await new Promise((r) => setTimeout(r, ms));
    await fixture.whenStable();
  };

  it('dia fora da janela abre em leitura: título com a data, sem rodapé, sem Concluir e sem controles de edição', async () => {
    const { el } = await montar({ data: '2026-10-08' });
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Quinta, 8 de outubro');
    expect(el.querySelector('cd-dia-leitura')).not.toBeNull();
    expect(el.querySelector('.cd-rodape')).toBeNull();
    expect(el.querySelector('#campo-anotacao')).toBeNull();
    expect(el.querySelector('.marca')).toBeNull();
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.includes('Concluir'))).toBe(false);
    expect(el.textContent).not.toContain('Você está editando um dia anterior');
    expect(el.textContent).toContain('Só para leitura. Dava para editar até 14 out.');
  });

  it('em leitura, ‹ vai até o começo do diário e › segue até hoje', async () => {
    const { fixture, el, store } = await montar({ data: '2026-10-08' });
    const anterior = () => el.querySelector<HTMLButtonElement>('[aria-label="Dia anterior"]');
    const proximo = () => el.querySelector<HTMLButtonElement>('[aria-label="Próximo dia"]');
    // Começo do diário em 18 out: 7 out fica antes dele.
    expect(anterior()?.disabled).toBe(true);
    expect(proximo()?.disabled).toBe(false);

    await store.concluirDia('2026-10-01');
    await fixture.whenStable();
    expect(store.primeiroDia()).toBe('2026-10-01');
    expect(anterior()?.disabled).toBe(false);

    fixture.componentRef.setInput('data', '2026-10-01');
    await fixture.whenStable();
    expect(anterior()?.disabled).toBe(true);
  });

  it('a virada do dia tira o dia da janela: grava o texto que estava sendo digitado e passa a leitura com aviso', async () => {
    const { fixture, el, store } = await montar();
    const avisos = TestBed.inject(Avisos);
    const campo = el.querySelector<HTMLTextAreaElement>('#campo-anotacao') as HTMLTextAreaElement;
    campo.focus();
    campo.value = 'Escrevendo perto da meia-noite.';
    campo.dispatchEvent(new Event('input'));
    // Antes do intervalo da gravação, o dia sai da janela.
    (TestBed.inject(Relogio) as unknown as RelogioFalso).hoje.set('2026-10-25');
    await esperar(fixture);

    expect(store.indice().diasPorData.get(DATA)?.anotacao).toBe('Escrevendo perto da meia-noite.');
    expect(el.querySelector('#campo-anotacao')).toBeNull();
    expect(el.querySelector('cd-dia-leitura .anotacao')?.textContent).toBe('Escrevendo perto da meia-noite.');
    expect(avisos.lista().map((a) => a.texto)).toContain(
      'Este dia saiu do período de edição. O que você escreveu foi salvo.',
    );
    expect(document.activeElement).toBe(el.querySelector('h1'));
  });

  it('a virada com a gravação falhando: nada de "foi salvo", continua em edição com o texto; resolvida a falha, passa a leitura', async () => {
    const { fixture, el, store } = await montar();
    const avisos = TestBed.inject(Avisos);
    const falhar = vi.spyOn(store, 'salvarAnotacao').mockRejectedValue(new Error('cheio'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const campo = el.querySelector<HTMLTextAreaElement>('#campo-anotacao') as HTMLTextAreaElement;
    campo.focus();
    campo.value = 'Não pode sumir.';
    campo.dispatchEvent(new Event('input'));
    (TestBed.inject(Relogio) as unknown as RelogioFalso).hoje.set('2026-10-25');
    await esperar(fixture);

    const textos = () => avisos.lista().map((a) => a.texto);
    expect(textos()).not.toContain(AVISO_SAIU_DA_JANELA);
    expect(textos()).toContain('Não deu para salvar neste celular. O que você escreveu continua aqui.');
    expect(el.querySelector('cd-dia-leitura')).toBeNull();
    expect(el.querySelector<HTMLTextAreaElement>('#campo-anotacao')?.value).toBe('Não pode sumir.');

    falhar.mockRestore();
    avisos
      .lista()
      .find((a) => a.fixo)
      ?.acoes[0].executar();
    await esperar(fixture);
    expect(store.indice().diasPorData.get(DATA)?.anotacao).toBe('Não pode sumir.');
    expect(el.querySelector('cd-dia-leitura')).not.toBeNull();
    expect(textos()).toContain(AVISO_SAIU_DA_JANELA);
  });

  it('a virada com o dia ainda na janela não muda o modo: continua gravando na data da rota', async () => {
    const { fixture, el, store } = await montar();
    (TestBed.inject(Relogio) as unknown as RelogioFalso).hoje.set('2026-10-19');
    await esperar(fixture);
    expect(el.querySelector('cd-dia-leitura')).toBeNull();
    const campo = el.querySelector<HTMLTextAreaElement>('#campo-anotacao') as HTMLTextAreaElement;
    campo.focus();
    campo.value = 'Depois da meia-noite.';
    campo.dispatchEvent(new Event('input'));
    campo.blur();
    await esperar(fixture);
    expect(store.indice().diasPorData.get(DATA)?.anotacao).toBe('Depois da meia-noite.');
    expect(store.indice().diasPorData.get('2026-10-19')).toBeUndefined();
  });
});

describe('anuncioDoDia', () => {
  it('diz a data e o modo; de outro ano, com o ano', () => {
    expect(anuncioDoDia('2026-11-27', '2026-12-07')).toBe('Sexta, 27 de novembro. Só leitura.');
    expect(anuncioDoDia('2026-12-06', '2026-12-07')).toBe('Domingo, 6 de dezembro. Dá para editar.');
    expect(anuncioDoDia('2026-12-01', '2026-12-07')).toBe('Terça, 1 de dezembro. Dá para editar.');
    expect(anuncioDoDia('2026-11-30', '2026-12-07')).toBe('Segunda, 30 de novembro. Só leitura.');
    expect(anuncioDoDia('2025-12-31', '2026-01-02')).toBe('Quarta, 31 de dezembro de 2025. Dá para editar.');
  });
});

describe('DiaPagina (folhear e voltar ao histórico)', () => {
  const esperar = async (fixture: { whenStable(): Promise<unknown> }) => {
    await new Promise((r) => setTimeout(r, 10));
    await fixture.whenStable();
  };
  /** Navegação falsa: troca a data da página como a rota faria. */
  const simularRota = (fixture: { componentRef: { setInput(n: string, v: unknown): void } }) => {
    const router = TestBed.inject(Router);
    return vi.spyOn(router, 'navigate').mockImplementation(async (comandos) => {
      fixture.componentRef.setInput('data', (comandos as string[])[1]);
      return true;
    });
  };
  const botoes = (el: HTMLElement, nome: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].filter(
      (b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === nome,
    );

  it('o seletor troca de dia mantendo a origem, sem empilhar, e anuncia a data e o modo', async () => {
    const { fixture, el, store } = await montar({ data: '2026-10-12', origem: 'historico' });
    await store.concluirDia('2026-10-01');
    await fixture.whenStable();
    const navegar = simularRota(fixture);
    const anterior = el.querySelector<HTMLButtonElement>('.seletor [aria-label="Dia anterior"]') as HTMLButtonElement;
    // 6º dia atrás: "Dia anterior" vai para o 7º, em leitura.
    expect(anterior.disabled).toBe(false);
    anterior.focus();
    anterior.click();
    await esperar(fixture);

    expect(navegar).toHaveBeenCalledWith(['/dia', '2026-10-11'], {
      replaceUrl: true,
      queryParamsHandling: 'preserve',
    });
    expect(el.querySelector('cd-dia-leitura')).not.toBeNull();
    expect(el.querySelector('main > [aria-live="polite"]')?.textContent?.trim()).toBe(
      'Domingo, 11 de outubro. Só leitura.',
    );
    expect(document.activeElement).toBe(anterior);

    el.querySelector<HTMLButtonElement>('.seletor [aria-label="Próximo dia"]')?.click();
    await esperar(fixture);
    expect(el.querySelector('main > [aria-live="polite"]')?.textContent?.trim()).toBe(
      'Segunda, 12 de outubro. Dá para editar.',
    );
  });

  it('em leitura, o fim da página tem "Dia anterior", "Próximo dia" e "Voltar ao histórico", antes do CVV', async () => {
    const { fixture, el, store } = await montar({ data: '2026-10-08' });
    await store.concluirDia('2026-10-01');
    await fixture.whenStable();
    const fim = el.querySelector('.fim-da-pagina') as HTMLElement;
    expect(fim).not.toBeNull();
    expect(fim.closest('cd-dia-leitura')).not.toBeNull();
    expect([...fim.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual([
      'Dia anterior',
      'Próximo dia',
      'Voltar ao histórico',
    ]);
    const cvv = el.querySelector('cd-apoio-cvv') as Element;
    expect(fim.compareDocumentPosition(cvv) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('pelos botões do fim, o foco vai para o título do novo dia; "Dia anterior" desativado no começo, "Próximo dia" em hoje', async () => {
    const { fixture, el, store } = await montar({ data: '2026-10-02' });
    await store.concluirDia('2026-10-01');
    await fixture.whenStable();
    simularRota(fixture);
    const fim = (nome: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('.fim-da-pagina button')].find(
        (b) => b.textContent?.trim() === nome,
      ) as HTMLButtonElement;

    fim('Dia anterior').click();
    await esperar(fixture);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Quinta, 1 de outubro');
    expect(document.activeElement).toBe(el.querySelector('h1'));
    expect(fim('Dia anterior').disabled).toBe(true);
    expect(botoes(el, 'Dia anterior').every((b) => b.disabled)).toBe(true);

    fixture.componentRef.setInput('origem', 'historico');
    fixture.componentRef.setInput('data', DATA);
    await fixture.whenStable();
    // Hoje, em edição, aberto pelo Histórico: o fim da página aparece, com "Próximo dia" desativado.
    expect(el.querySelector('.cd-rodape')).not.toBeNull();
    expect(fim('Próximo dia').disabled).toBe(true);
    expect(fim('Dia anterior').disabled).toBe(false);
  });

  it('em edição aberta por Hoje, não há fim de página e a seta volta ao início', async () => {
    const { el } = await montar();
    expect(el.querySelector('.fim-da-pagina')).toBeNull();
    expect(el.querySelector('a.voltar')?.getAttribute('aria-label')).toBe('Voltar ao início');
    expect(el.querySelector('a.voltar')?.getAttribute('href')).toBe('/hoje');
  });

  it('aberta pelo Histórico: a seta diz "Voltar ao histórico" e cada dia aberto vira o ponto da lista', async () => {
    const { fixture, el } = await montar({ data: '2026-10-15', origem: 'historico' });
    const posicao = TestBed.inject(PosicaoHistorico);
    expect(posicao.diaEmFoco).toBe('2026-10-15');
    simularRota(fixture);
    el.querySelector<HTMLButtonElement>('.seletor [aria-label="Dia anterior"]')?.click();
    await esperar(fixture);
    expect(posicao.diaEmFoco).toBe('2026-10-14');
    expect(el.querySelector('button.voltar')?.getAttribute('aria-label')).toBe('Voltar ao histórico');
  });

  it('voltar ao histórico: com entrada anterior do app, volta no navegador; sem ela, navega para /historico', async () => {
    const { fixture, el } = await montar({ data: '2026-10-15', origem: 'historico' });
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    const navegar = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const voltar = vi.spyOn(location, 'back').mockImplementation(() => undefined);
    const seta = el.querySelector<HTMLButtonElement>('button.voltar') as HTMLButtonElement;

    history.replaceState({ navigationId: 1 }, '');
    seta.click();
    expect(navegar).toHaveBeenCalledWith('/historico');
    expect(voltar).not.toHaveBeenCalled();

    history.replaceState({ navigationId: 3 }, '');
    seta.click();
    expect(voltar).toHaveBeenCalledTimes(1);

    // Sem a origem (leitura aberta por um link), o botão do fim navega para o Histórico.
    navegar.mockClear();
    fixture.componentRef.setInput('origem', undefined);
    fixture.componentRef.setInput('data', '2026-10-08');
    await fixture.whenStable();
    [...el.querySelectorAll<HTMLButtonElement>('.fim-da-pagina button')]
      .find((b) => b.textContent?.trim() === 'Voltar ao histórico')
      ?.click();
    expect(navegar).toHaveBeenCalledWith('/historico');
    expect(voltar).toHaveBeenCalledTimes(1);
    history.replaceState(null, '');
  });
});
