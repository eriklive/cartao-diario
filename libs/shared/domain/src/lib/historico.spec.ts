import type { Comportamento, DataLocal, Dia, Fechamento, Registro } from '@cartao/shared/models';
import { somarDias } from './datas';
import {
  fatiarHistorico,
  montarHistorico,
  resumoDoDia,
  type GrupoDoHistorico,
  type SemanaNoHistorico,
  type SemanasVazias,
} from './historico';
import { indexar } from './resumos';

const T = '2026-10-18T21:00:00.000Z';
/** Sexta-feira. A janela de edição vai de 5 a 11 de dezembro. */
const HOJE = '2026-12-11';

function comportamento(p: Partial<Comportamento> & Pick<Comportamento, 'nome'>): Comportamento {
  return {
    id: crypto.randomUUID(),
    tipo: 'alvo',
    ordem: 0,
    ativoDesde: '2026-01-01',
    criadoEm: T,
    atualizadoEm: T,
    ...p,
  };
}

const matar = comportamento({ nome: 'Me matar', tipo: 'impulso', chave: 'me-matar', ordem: 0 });
const ferir = comportamento({ nome: 'Me ferir', tipo: 'impulso', chave: 'me-ferir', ordem: 1 });
const drogas = comportamento({ nome: 'Usar drogas', tipo: 'impulso', chave: 'usar-drogas', ordem: 2 });
const autovalidacao = comportamento({ nome: 'Autovalidação', ordem: 0 });
const brigar = comportamento({ nome: 'Brigar em casa', ordem: 1 });
const TODOS = [matar, ferir, drogas, autovalidacao, brigar];

function registro(data: DataLocal, c: Comportamento, p: Partial<Registro> = {}): Registro {
  return { data, comportamentoId: c.id, intensidade: 1, seguiu: false, criadoEm: T, atualizadoEm: T, ...p };
}

function dia(data: DataLocal, p: Partial<Dia> = {}): Dia {
  return { data, criadoEm: T, atualizadoEm: T, ...p };
}

const resumir = (dias: Dia[], registros: Registro[], data: DataLocal, comportamentos = TODOS) =>
  resumoDoDia(indexar(dias, registros), data, comportamentos, HOJE);

const HABILIDADES = ['atencao-plena.mente-sabia', 'tolerancia.tip', 'regulacao.acao-oposta'];

describe('resumoDoDia', () => {
  it('maior impulso, comportamentos do maior para o menor com texto pronto, habilidades, H e anotação', () => {
    const r = resumir(
      [
        dia('2026-12-10', {
          habilidades: HABILIDADES,
          usoHabilidade: 5,
          anotacao: '\n  Dia pesado, mas liguei  \nDepois melhorou',
        }),
      ],
      [
        registro('2026-12-10', autovalidacao, { intensidade: 2, seguiu: null }),
        registro('2026-12-10', ferir, { intensidade: 4, seguiu: false }),
      ],
      '2026-12-10',
    );
    expect(r.estado).toBe('com-registro');
    expect(r.maiorImpulso).toBe(4);
    expect(r.comportamentos.map((c) => c.texto)).toEqual(['Me ferir 4 · não agiu', 'Autovalidação 2']);
    expect(r.outros).toBe(0);
    expect(r.textoOutros).toBe('');
    expect(r.habilidades).toBe(3);
    expect(r.usoHabilidade).toBe(5);
    expect(r.anotacao).toBe('Dia pesado, mas liguei');
    expect(r.rotuloFalado).toBe(
      'Quinta, 10 de dezembro: Me ferir, impulso 4, não agiu; Autovalidação, impulso 2; 3 habilidades; uso de habilidades 5; anotação: Dia pesado, mas liguei',
    );
  });

  it('com 4 marcados, mostra os 2 de maior impulso e conta os outros', () => {
    const data = '2026-12-09';
    const r = resumir(
      [],
      [
        registro(data, matar, { intensidade: 0, seguiu: false }),
        registro(data, ferir, { intensidade: 3, seguiu: true }),
        registro(data, drogas, { intensidade: 2, seguiu: true }),
        registro(data, brigar, { intensidade: 5, seguiu: false }),
      ],
      data,
    );
    expect(r.comportamentos.map((c) => c.texto)).toEqual(['Brigar em casa 5 · não agiu', 'Me ferir 3 · agiu']);
    expect(r.outros).toBe(2);
    expect(r.textoOutros).toBe('+2 comportamentos');
    expect(r.rotuloFalado).toContain('mais 2 comportamentos');

    const um = resumir([], [registro(data, matar), registro(data, ferir), registro(data, drogas)], data);
    expect(um.textoOutros).toBe('+1 comportamento');
  });

  it('textos: impulso 0, agiu, sem nota e "agiu?" sem resposta; empate pela ordem dos comportamentos', () => {
    const data = '2026-12-08';
    const r = resumir(
      [],
      [
        registro(data, autovalidacao, { intensidade: null, seguiu: null }),
        registro(data, matar, { intensidade: 0, seguiu: false }),
      ],
      data,
    );
    expect(r.comportamentos.map((c) => c.texto)).toEqual(['Me matar 0', 'Autovalidação · sem nota']);
    expect(r.maiorImpulso).toBe(0);
    expect(r.rotuloFalado).toBe('Terça, 8 de dezembro: Me matar, impulso 0; Autovalidação, sem nota');

    const so = resumir([], [registro(data, autovalidacao, { intensidade: null, seguiu: null })], data);
    expect(so.maiorImpulso).toBeNull();
    expect(so.estado).toBe('com-registro');

    const empate = resumir(
      [],
      [
        registro(data, brigar, { intensidade: 3, seguiu: null }),
        registro(data, drogas, { intensidade: 2, seguiu: true }),
        registro(data, ferir, { intensidade: 3, seguiu: null }),
      ],
      data,
    );
    expect(empate.comportamentos.map((c) => c.texto)).toEqual(['Me ferir 3', 'Brigar em casa 3']);
    expect(resumir([], [registro(data, drogas, { intensidade: 2, seguiu: true })], data).comportamentos[0].texto).toBe(
      'Usar drogas 2 · agiu',
    );
  });

  it('usa o nome atual, também de arquivado ou oculto; lápide e comportamento removido não entram', () => {
    const data = '2026-11-20';
    const renomeado = { ...brigar, nome: 'Discutir', arquivadoEm: '2026-11-25' };
    const oculto = { ...drogas, ocultoEm: T };
    const removido = comportamento({ nome: 'Antigo', removidoEm: T });
    const r = resumir(
      [],
      [
        registro(data, brigar, { intensidade: 2, seguiu: true }),
        registro(data, drogas, { intensidade: 1, seguiu: false }),
        registro(data, removido, { intensidade: 5 }),
        registro(data, ferir, { intensidade: 4, removidoEm: T }),
      ],
      data,
      [matar, ferir, oculto, autovalidacao, renomeado, removido],
    );
    expect(r.comportamentos.map((c) => c.texto)).toEqual(['Discutir 2 · agiu', 'Usar drogas 1 · não agiu']);
    expect(r.outros).toBe(0);
    expect(r.maiorImpulso).toBe(2);

    const soRemovido = resumir([], [registro(data, removido, { intensidade: 5 })], data, [matar, removido]);
    expect(soRemovido.estado).toBe('sem-registro');
  });

  it('dia antigo (formato por comportamento): habilidades unidas e o maior H pelo consolidarDia', () => {
    const data = '2026-10-02';
    const r = resumir(
      [],
      [
        registro(data, ferir, { intensidade: 2, usoHabilidade: 3, habilidades: ['tolerancia.tip'] }),
        registro(data, autovalidacao, {
          intensidade: 1,
          usoHabilidade: 6,
          habilidades: ['tolerancia.tip', 'atencao-plena.mente-sabia'],
        }),
      ],
      data,
    );
    expect(r.habilidades).toBe(2);
    expect(r.usoHabilidade).toBe(6);
  });

  it('estados e rótulo falado: revisado sem nada, passado sem nada, hoje sem nada e só anotação', () => {
    const revisado = resumir([dia('2026-12-09', { concluidoEm: T })], [], '2026-12-09');
    expect(revisado.estado).toBe('revisado-vazio');
    expect(revisado.rotuloFalado).toBe('Quarta, 9 de dezembro: nada marcado, tudo conta como 0');

    const vazio = resumir([], [], '2026-12-08');
    expect(vazio.estado).toBe('sem-registro');
    expect(vazio.rotuloFalado).toBe('Terça, 8 de dezembro: sem registro');

    const hoje = resumir([], [], HOJE);
    expect(hoje.estado).toBe('hoje-vazio');
    expect(hoje.ehHoje).toBe(true);
    expect(hoje.rotuloFalado).toBe('Sexta, 11 de dezembro, hoje: ainda não preenchido');

    const anotacao = resumir([dia('2026-12-07', { anotacao: 'Só escrevi' })], [], '2026-12-07');
    expect(anotacao.estado).toBe('com-registro');
    expect(anotacao.rotuloFalado).toBe('Segunda, 7 de dezembro: anotação: Só escrevi');

    expect(resumir([dia('2026-12-07', { anotacao: '  \n ' })], [], '2026-12-07').estado).toBe('sem-registro');
    expect(resumir([dia('2026-12-07', { habilidades: [], usoHabilidade: 0 })], [], '2026-12-07').estado).toBe(
      'com-registro',
    );
  });
});

/*
 * Cenário: diário desde quarta, 28 out. Hoje é sexta, 11 dez.
 * - 26 out–1 nov: registro só em 30 out.
 * - 2 a 22 nov: nada (3 semanas).
 * - 23–29 nov: 23 concluído sem marcar nada, 24 a 28 vazios, 29 com registro.
 * - 30 nov–6 dez: registro em 30 nov e 3 dez; 1 e 2 vazios; 4 vazio fora da janela; 5 e 6 vazios na janela.
 * - 7–13 dez: 7 a 10 vazios (na janela) e hoje vazio.
 */
const PRIMEIRO_DIA = '2026-10-28';
const fechamento = (semanaInicio: DataLocal, fechada: boolean): Fechamento => ({
  semanaInicio,
  tarefaCasa: '',
  resultadoTarefa: '',
  progresso: null,
  entradasSessao: {},
  notasTerapeuta: '',
  criadoEm: T,
  atualizadoEm: T,
  ...(fechada ? { fechadaEm: T } : {}),
});
const cenario = () =>
  montarHistorico({
    indice: indexar(
      [dia('2026-11-23', { concluidoEm: T })],
      [
        registro('2026-10-30', ferir, { intensidade: 2 }),
        registro('2026-11-29', ferir, { intensidade: 3 }),
        registro('2026-11-30', autovalidacao, { intensidade: 1 }),
        registro('2026-12-03', autovalidacao, { intensidade: 1 }),
      ],
    ),
    comportamentos: TODOS,
    fechamentos: new Map([
      ['2026-11-23', fechamento('2026-11-23', true)],
      ['2026-11-30', fechamento('2026-11-30', false)],
    ]),
    primeiroDia: PRIMEIRO_DIA,
    hoje: HOJE,
  });

const semana = (g: GrupoDoHistorico | undefined) => g as SemanaNoHistorico;
const datasDosItens = (g: GrupoDoHistorico | undefined) =>
  semana(g).itens.map((i) => (i.tipo === 'dia' ? i.resumo.data : `${i.inicio}..${i.fim}`));

describe('montarHistorico', () => {
  const { grupos, comecoDoDiario, textoComeco } = cenario();

  it('grupos da semana mais recente para a mais antiga, com as semanas vazias num bloco', () => {
    expect(grupos.map((g) => `${g.tipo}:${g.inicio}`)).toEqual([
      'semana:2026-12-07',
      'semana:2026-11-30',
      'semana:2026-11-23',
      'semanas-vazias:2026-11-02',
      'semana:2026-10-26',
    ]);
    expect(comecoDoDiario).toBe(PRIMEIRO_DIA);
    expect(textoComeco).toBe('Começo do seu diário: 28 out 2026.');
  });

  it('semana atual: período com "esta semana", sem dias futuros; 4 dias vazios na janela ficam como dias', () => {
    const atual = semana(grupos[0]);
    expect(atual.periodo).toBe('7–13 dez · esta semana');
    expect(atual.estaSemana).toBe(true);
    expect(atual.contagem).toBe('Nenhum dia com registro');
    expect(atual.fechada).toBe(false);
    expect(datasDosItens(atual)).toEqual(['2026-12-11', '2026-12-10', '2026-12-09', '2026-12-08', '2026-12-07']);
    expect(atual.itens[0].tipo === 'dia' && atual.itens[0].resumo.estado).toBe('hoje-vazio');
  });

  it('2 dias vazios seguidos fora da janela ficam como dias; 1 também', () => {
    const s = semana(grupos[1]);
    expect(s.periodo).toBe('30 nov–6 dez');
    expect(s.contagem).toBe('2 de 7 dias com registro');
    expect(s.fechada).toBe(false);
    expect(datasDosItens(s)).toEqual([
      '2026-12-06',
      '2026-12-05',
      '2026-12-04',
      '2026-12-03',
      '2026-12-02',
      '2026-12-01',
      '2026-11-30',
    ]);
  });

  it('5 dias vazios seguidos fora da janela viram uma sequência', () => {
    const s = semana(grupos[2]);
    expect(s.periodo).toBe('23–29 nov');
    expect(s.contagem).toBe('2 de 7 dias com registro');
    expect(s.fechada).toBe(true);
    expect(datasDosItens(s)).toEqual(['2026-11-29', '2026-11-24..2026-11-28', '2026-11-23']);
    const sequencia = s.itens[1];
    expect(sequencia).toMatchObject({ tipo: 'sequencia', dias: 5, texto: '24 a 28 nov · sem registro' });
    expect(s.itens[2].tipo === 'dia' && s.itens[2].resumo.estado).toBe('revisado-vazio');
  });

  it('3 semanas seguidas sem registro viram um único bloco com o período', () => {
    const bloco = grupos[3] as SemanasVazias;
    expect(bloco).toMatchObject({
      tipo: 'semanas-vazias',
      inicio: '2026-11-02',
      fim: '2026-11-22',
      semanas: 3,
      titulo: '3 semanas sem registro',
      periodo: '2 a 22 nov',
    });
  });

  it('com o primeiro dia numa quarta, a primeira semana não tem segunda nem terça', () => {
    const primeira = semana(grupos[4]);
    expect(primeira.periodo).toBe('26 out–1 nov');
    expect(primeira.contagem).toBe('1 de 5 dias com registro');
    expect(datasDosItens(primeira)).toEqual(['2026-11-01', '2026-10-31', '2026-10-30', '2026-10-29', '2026-10-28']);
  });

  it('uma semana vazia sozinha fora da janela vira "1 semana sem registro"', () => {
    const { grupos: g } = montarHistorico({
      indice: indexar([], [registro('2026-11-30', ferir), registro('2026-11-16', ferir)]),
      comportamentos: TODOS,
      fechamentos: new Map(),
      primeiroDia: '2026-11-16',
      hoje: HOJE,
    });
    const bloco = g.find((x) => x.tipo === 'semanas-vazias') as SemanasVazias;
    expect(bloco).toMatchObject({ semanas: 1, titulo: '1 semana sem registro', periodo: '23 a 29 nov' });
  });

  it('dia só com registro de comportamento removido: linha e cabeçalho concordam (sem registro)', () => {
    const removido = comportamento({ nome: 'Antigo', removidoEm: T });
    const { grupos: g } = montarHistorico({
      indice: indexar(
        [],
        [
          registro('2026-11-30', ferir),
          // Semana de 23 a 29 nov: só um dia, e só com o comportamento removido.
          registro('2026-11-25', removido, { intensidade: 4 }),
          registro('2026-11-16', ferir),
          // Semana de 16 a 22 nov: um dia com registro e outro só com o removido.
          registro('2026-11-18', removido, { intensidade: 2 }),
        ],
      ),
      comportamentos: [...TODOS, removido],
      fechamentos: new Map(),
      primeiroDia: '2026-11-16',
      hoje: HOJE,
    });
    // A semana com só o removido vira bloco de semana vazia, como a linha do dia indicaria.
    const bloco = g.find((x) => x.tipo === 'semanas-vazias') as SemanasVazias;
    expect(bloco).toMatchObject({ inicio: '2026-11-23', semanas: 1 });
    const s = semana(g.find((x) => x.inicio === '2026-11-16'));
    expect(s.contagem).toBe('1 de 7 dias com registro');
    const dia18 = s.itens.find((i) => i.tipo === 'dia' && i.resumo.data === '2026-11-18');
    // 17 a 22 nov viram uma sequência sem registro, inclusive o dia 18.
    expect(dia18).toBeUndefined();
    expect(datasDosItens(s)).toEqual(['2026-11-17..2026-11-22', '2026-11-16']);
  });

  it('nenhum texto gerado fala em falta, perda ou porcentagem', () => {
    const json = JSON.stringify(cenario()).toLowerCase();
    expect(json).not.toContain('falt');
    expect(json).not.toContain('perd');
    expect(json).not.toContain('%');
  });
});

describe('fatiarHistorico', () => {
  const dezSemanas = montarHistorico({
    indice: indexar(
      [],
      Array.from({ length: 10 }, (_, i) => registro(somarDias('2026-12-07', -7 * i), ferir)),
    ),
    comportamentos: TODOS,
    fechamentos: new Map(),
    primeiroDia: somarDias('2026-12-07', -63),
    hoje: HOJE,
  }).grupos;

  it('lotes de 4 grupos: 2 lotes mostram 8 e há mais; 3 lotes mostram os 10', () => {
    expect(dezSemanas).toHaveLength(10);
    expect(fatiarHistorico(dezSemanas, 2)).toMatchObject({ haMais: true, semanasNoUltimoLote: 4 });
    expect(fatiarHistorico(dezSemanas, 2).visiveis).toHaveLength(8);
    expect(fatiarHistorico(dezSemanas, 3)).toMatchObject({ haMais: false, semanasNoUltimoLote: 2 });
    expect(fatiarHistorico(dezSemanas, 3).visiveis).toHaveLength(10);
  });

  it('um bloco de semanas vazias conta como um grupo, mas soma as semanas de calendário', () => {
    const { grupos } = cenario();
    const fatia = fatiarHistorico(grupos, 1);
    expect(fatia.visiveis.map((g) => g.tipo)).toEqual(['semana', 'semana', 'semana', 'semanas-vazias']);
    expect(fatia.haMais).toBe(true);
    expect(fatia.semanasNoUltimoLote).toBe(6);
    expect(fatiarHistorico(grupos, 2)).toMatchObject({ haMais: false, semanasNoUltimoLote: 1 });
  });
});

describe('volume (RN8)', () => {
  it('1.500 dias montam o histórico em menos de 200 ms', () => {
    const primeiroDia = somarDias(HOJE, -1499);
    const registros: Registro[] = [];
    const dias: Dia[] = [];
    for (let i = 0; i < 1500; i++) {
      const data = somarDias(primeiroDia, i);
      if (i % 5 === 3) continue;
      registros.push(
        registro(data, ferir, { intensidade: i % 6, seguiu: i % 6 ? i % 2 === 0 : false }),
        registro(data, autovalidacao, { intensidade: (i + 2) % 6, seguiu: null }),
        registro(data, brigar, { intensidade: null, seguiu: null }),
      );
      dias.push(
        dia(data, { habilidades: HABILIDADES.slice(0, i % 4), usoHabilidade: i % 8, anotacao: `Dia ${i}\nmais` }),
      );
    }
    const indice = indexar(dias, registros);
    const inicio = performance.now();
    const { grupos } = montarHistorico({
      indice,
      comportamentos: TODOS,
      fechamentos: new Map(),
      primeiroDia,
      hoje: HOJE,
    });
    const duracao = performance.now() - inicio;
    expect(grupos.length).toBeGreaterThan(200);
    expect(duracao).toBeLessThan(200);
  });
});
