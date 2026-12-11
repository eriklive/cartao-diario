import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Content } from 'pdfmake/interfaces';
import type { Comportamento, Dados, Registro } from '@cartao/shared/models';
import { contarDiasRegistrados, montarExportacao, nomeArquivoExportacao, type OpcoesExportacao } from './modelo';
import { criarDocumentoPdf } from './pdf';
import { criarPlanilha } from './planilha';

const T = '2026-10-18T21:00:00.000Z';

function comportamento(p: Partial<Comportamento> & Pick<Comportamento, 'nome'>): Comportamento {
  return {
    id: crypto.randomUUID(),
    tipo: 'alvo',
    ordem: 0,
    ativoDesde: '2026-10-06',
    criadoEm: T,
    atualizadoEm: T,
    ...p,
  };
}

const matar = comportamento({ nome: 'Me matar', tipo: 'impulso', chave: 'me-matar', ordem: 0 });
const ferir = comportamento({ nome: 'Me ferir', tipo: 'impulso', chave: 'me-ferir', ordem: 1 });
const drogas = comportamento({ nome: 'Usar drogas', tipo: 'impulso', chave: 'usar-drogas', ordem: 2 });
const alvo = comportamento({ nome: 'Gastar demais', ordem: 0 });
const arquivado = comportamento({ nome: 'Brigar', ordem: 1, arquivadoEm: '2026-10-09' });

function registro(p: Partial<Registro> & Pick<Registro, 'data' | 'comportamentoId'>): Registro {
  return { intensidade: 1, seguiu: false, usoHabilidade: 0, habilidades: [], criadoEm: T, atualizadoEm: T, ...p };
}

const dados: Dados = {
  perfil: { nome: 'Ana', lembrete: { ativo: true, horario: '21:00' }, atualizadoEm: T },
  comportamentos: [matar, ferir, drogas, alvo, arquivado],
  dias: [{ data: '2026-10-13', concluidoEm: T, criadoEm: T, atualizadoEm: T }],
  registros: [
    registro({ data: '2026-10-07', comportamentoId: arquivado.id, intensidade: 2 }),
    registro({
      data: '2026-10-12',
      comportamentoId: ferir.id,
      intensidade: 3,
      usoHabilidade: 5,
      habilidades: ['atencao-plena.mente-sabia', 'tolerancia.tip'],
    }),
    registro({ data: '2026-10-14', comportamentoId: drogas.id, intensidade: 1, seguiu: true }),
  ],
  fechamentos: [
    {
      semanaInicio: '2026-10-12',
      tarefaCasa: 'Praticar TIP',
      resultadoTarefa: 'Consegui duas vezes',
      progresso: 1,
      entradasSessao: { 'deixar-terapia': 1, 'fazer-melhor': 4 },
      notasTerapeuta: 'Semana difícil no trabalho',
      fechadaEm: T,
      criadoEm: T,
      atualizadoEm: T,
    },
  ],
};

const opcoes: OpcoesExportacao = {
  periodo: { inicio: '2026-10-06', fim: '2026-10-15' },
  incluir: { registros: true, fechamento: true, notas: true, anotacoes: false },
  hoje: '2026-10-15',
  primeiroDia: '2026-10-06',
};

describe('montarExportacao', () => {
  const modelo = montarExportacao(dados, opcoes);

  it('gera uma semana por segunda-feira do período', () => {
    expect(modelo.semanas.map((s) => s.semanaInicio)).toEqual(['2026-10-05', '2026-10-12']);
    expect(modelo.nome).toBe('Ana');
    expect(modelo.ultimoRegistro).toBe('2026-10-14');
  });

  it('inclui o arquivado só na semana em que ele estava ativo', () => {
    expect(modelo.semanas[0].colunas.map((c) => c.nome)).toEqual([
      'Me matar',
      'Me ferir',
      'Usar drogas',
      'Gastar demais',
      'Brigar',
    ]);
    expect(modelo.semanas[1].colunas.map((c) => c.nome)).toEqual([
      'Me matar',
      'Me ferir',
      'Usar drogas',
      'Gastar demais',
    ]);
  });

  it('preenche zeros nos dias preenchidos e deixa vazio o resto', () => {
    const semana = modelo.semanas[1];
    const [seg, ter, qua, qui] = semana.linhas;
    expect(seg.celulas[1]).toEqual({ i: 3, a: 'N', destaque: true });
    expect(seg.celulas[0]).toEqual({ i: 0, a: 'N', destaque: false });
    // H é do dia: o registro antigo com H 5 vira o H da segunda; terça (só concluída) fica sem resposta.
    expect(seg.usoHabilidade).toBe(5);
    expect(seg.habilidades).toEqual(['atencao-plena.mente-sabia', 'tolerancia.tip']);
    expect(ter.usoHabilidade).toBeNull();
    expect(qui.usoHabilidade).toBeNull();
    expect(ter.preenchido).toBe(true);
    expect(ter.celulas.every((c) => c?.i === 0)).toBe(true);
    expect(qua.celulas[2]).toMatchObject({ i: 1, a: 'S' });
    expect(qui.preenchido).toBe(false);
    expect(qui.celulas.every((c) => c === null)).toBe(true);
    expect(semana.linhas[4].foraDoPeriodo).toBe(true);
  });

  it('monta o cartão de habilidades e o resumo da semana', () => {
    const semana = modelo.semanas[1];
    const mente = semana.habilidades[0].subsecoes[0].habilidades.find((h) => h.nome === 'Mente Sábia');
    expect(mente?.usada).toEqual([true, false, false, false, false, false, false]);
    expect(semana.habilidadesMaisUsadas.map((h) => h.nome)).toEqual(['Mente Sábia', 'TIP']);
    expect(semana.frequencia).toEqual({ preenchidos: 3, total: 3, faltaram: [] });
    expect(semana.fechamento?.tarefaCasa).toBe('Praticar TIP');
  });

  it('lista os 4 módulos do manual e marca DEAR MAN para registros antigos com DEAR e MAN', () => {
    const comLegado = montarExportacao(
      {
        ...dados,
        registros: [
          ...dados.registros,
          registro({
            data: '2026-10-13',
            comportamentoId: alvo.id,
            habilidades: ['interpessoal.dear', 'interpessoal.man'],
          }),
        ],
      },
      opcoes,
    );
    const semana = comLegado.semanas[1];
    expect(semana.habilidades.map((m) => m.modulo)).toEqual([
      'Atenção Plena',
      'Efetividade Interpessoal',
      'Regulação Emocional',
      'Tolerância ao Mal-estar',
    ]);
    const dearMan = semana.habilidades[1].subsecoes[0].habilidades.find((h) => h.id === 'interpessoal.dear-man');
    expect(dearMan?.usada).toEqual([false, true, false, false, false, false, false]);
    expect(semana.habilidadesMaisUsadas).toContainEqual({ id: 'interpessoal.dear-man', nome: 'DEAR MAN', dias: 1 });
    expect(semana.habilidadesMaisUsadas.filter((h) => h.nome === 'DEAR MAN')).toHaveLength(1);
  });

  it('canoniza DEAR e MAN numa linha só de DEAR MAN na planilha', () => {
    const comLegado = montarExportacao(
      {
        ...dados,
        registros: [
          ...dados.registros,
          registro({
            data: '2026-10-13',
            comportamentoId: alvo.id,
            habilidades: ['interpessoal.dear', 'interpessoal.man'],
          }),
        ],
      },
      opcoes,
    );
    const dia = comLegado.dias.find((d) => d.data === '2026-10-13');
    expect(dia?.habilidadeIds).toEqual(['interpessoal.dear-man']);
    const aba = criarPlanilha(comLegado).find((a) => a.sheet === 'Habilidades');
    const dearMan = aba?.data.filter((row) => row.includes('DEAR MAN')) ?? [];
    expect(dearMan).toHaveLength(1);
    expect(dearMan[0]).toContain('Efetividade Interpessoal');
  });

  it('gera uma linha por dia preenchido × item', () => {
    expect(modelo.linhas).toHaveLength(5 + 4 * 3);
    const linha = modelo.linhas.find((l) => l.item === 'Me ferir' && l.data === '2026-10-12');
    expect(linha).toMatchObject({ intensidade: 3, destaque: true, semanaIso: 42 });
    expect(linha).not.toHaveProperty('usoHabilidade');
    expect(linha).not.toHaveProperty('habilidades');
  });

  it('gera uma linha de "Dias" por dia do período dentro do uso, com H e nomes do dia', () => {
    // Período de 06/10 a 15/10, hoje 15/10, primeiro dia 06/10: 10 dias.
    expect(modelo.dias.map((d) => d.data)).toEqual([
      '2026-10-06',
      '2026-10-07',
      '2026-10-08',
      '2026-10-09',
      '2026-10-10',
      '2026-10-11',
      '2026-10-12',
      '2026-10-13',
      '2026-10-14',
      '2026-10-15',
    ]);
    expect(modelo.dias.find((d) => d.data === '2026-10-12')).toEqual({
      data: '2026-10-12',
      dia: 'Seg',
      semanaIso: 42,
      usoHabilidade: 5,
      habilidadeIds: ['atencao-plena.mente-sabia', 'tolerancia.tip'],
      habilidades: ['Mente Sábia', 'TIP'],
    });
    expect(modelo.dias.find((d) => d.data === '2026-10-13')?.usoHabilidade).toBeNull();
  });

  it('dia no modelo novo sai com as habilidades na ordem do catálogo, não na do toque', () => {
    const dia = {
      data: '2026-10-13',
      habilidades: ['tolerancia.tip', 'atencao-plena.mente-sabia'],
      usoHabilidade: null,
      criadoEm: T,
      atualizadoEm: T,
    };
    const m = montarExportacao({ ...dados, dias: [dia] }, opcoes);
    expect(m.dias.find((d) => d.data === '2026-10-13')?.habilidades).toEqual(['Mente Sábia', 'TIP']);
    expect(m.semanas[1].linhas.find((l) => l.data === '2026-10-13')?.habilidades).toEqual([
      'atencao-plena.mente-sabia',
      'tolerancia.tip',
    ]);
  });

  it('nomeia o arquivo e conta os dias registrados', () => {
    expect(nomeArquivoExportacao(opcoes.periodo, 'pdf')).toBe('cartao-diario_2026-10-06_a_2026-10-15.pdf');
    expect(contarDiasRegistrados(dados, opcoes.periodo)).toBe(4);
  });
});

/** Todos os objetos de um nó do pdfmake, em profundidade. */
function nos(no: unknown): Record<string, unknown>[] {
  if (Array.isArray(no)) return no.flatMap(nos);
  if (no && typeof no === 'object') return [no as Record<string, unknown>, ...Object.values(no).flatMap(nos)];
  return [];
}

describe('"Usar drogas" oculto na exportação', () => {
  const oculto = { ...drogas, ocultoEm: T };
  const comOculto: Dados = { ...dados, comportamentos: [matar, ferir, oculto, alvo, arquivado] };
  const modelo = montarExportacao(comOculto, opcoes);

  it('a coluna aparece só na semana em que ele tem registro (RN18)', () => {
    expect(modelo.semanas[0].colunas.map((c) => c.nome)).not.toContain('Usar drogas');
    expect(modelo.semanas[1].colunas.map((c) => c.nome)).toContain('Usar drogas');
  });

  it('na semana com registro, só o dia do registro tem célula', () => {
    const semana = modelo.semanas[1];
    const k = semana.colunas.findIndex((c) => c.nome === 'Usar drogas');
    const comCelula = semana.linhas.filter((l) => l.celulas[k]).map((l) => l.data);
    expect(comCelula).toEqual(['2026-10-14']);
  });

  it('PDF e planilha seguem o modelo', () => {
    const diario = criarPlanilha(modelo)[0].data;
    const itens = diario.slice(1).map((linha) => linha.find((c) => c === 'Usar drogas'));
    expect(itens.filter(Boolean)).toHaveLength(1);
    const semana1 = { ...opcoes, periodo: { inicio: '2026-10-06', fim: '2026-10-11' } };
    const pdf = (d: Dados) => JSON.stringify(criarDocumentoPdf(montarExportacao(d, semana1)).content);
    expect(pdf(dados)).toContain('Usar drogas');
    expect(pdf(comOculto)).not.toContain('Usar drogas');
    expect(JSON.stringify(criarDocumentoPdf(modelo).content)).toContain('Usar drogas');
  });
});

describe('PDF', () => {
  it('tem uma página de cartão e uma de habilidades por semana', () => {
    const doc = criarDocumentoPdf(montarExportacao(dados, opcoes));
    expect(doc.pageOrientation).toBe('landscape');
    expect(doc.content).toHaveLength(4);
  });

  it('distribui os 4 módulos em duas colunas no cartão de habilidades', () => {
    const doc = criarDocumentoPdf(montarExportacao(dados, opcoes));
    const pagina = (doc.content as unknown[])[1];
    const colunas = nos(pagina).find(
      (n) => Array.isArray(n['columns']) && n['columns'].every((c) => c && typeof c === 'object' && 'table' in c),
    )?.['columns'] as unknown[];
    const modulos = colunas.map((c) =>
      nos(c)
        .filter((n) => n['style'] === 'grupo')
        .map((n) => n['text']),
    );
    expect(modulos).toEqual([
      ['ATENÇÃO PLENA', 'EFETIVIDADE INTERPESSOAL'],
      ['REGULAÇÃO EMOCIONAL', 'TOLERÂNCIA AO MAL-ESTAR'],
    ]);
    const nomes = nos(pagina).map((n) => n['text']);
    expect(nomes).toContain('Autovalidação');
    expect(nomes).toContain('DEAR MAN');
  });

  it('omite o cartão de habilidades sem registros', () => {
    const doc = criarDocumentoPdf(
      montarExportacao(dados, {
        ...opcoes,
        incluir: { registros: false, fechamento: true, notas: false, anotacoes: false },
      }),
    );
    expect(doc.content).toHaveLength(2);
  });

  it('renderiza de verdade com o pdfmake', async () => {
    const require = createRequire(import.meta.url);
    const pdfmake = require('pdfmake');
    const fontes = join(dirname(require.resolve('pdfmake/package.json')), 'build', 'fonts', 'Roboto');
    pdfmake.setFonts({
      Roboto: {
        normal: join(fontes, 'Roboto-Regular.ttf'),
        bold: join(fontes, 'Roboto-Medium.ttf'),
        italics: join(fontes, 'Roboto-Italic.ttf'),
        bolditalics: join(fontes, 'Roboto-MediumItalic.ttf'),
      },
    });
    pdfmake.setUrlAccessPolicy(() => false);
    pdfmake.setLocalAccessPolicy((caminho: string) => caminho.startsWith(fontes));
    const buffer: Buffer = await pdfmake.createPdf(criarDocumentoPdf(montarExportacao(dados, opcoes))).getBuffer();
    const texto = buffer.toString('latin1');
    expect(texto.startsWith('%PDF')).toBe(true);
    expect(texto.match(/\/Type \/Page\b/g)?.length).toBe(4);
  });
});

describe('planilha', () => {
  it('tem as abas do desenho e destaca impulso 3 ou mais', () => {
    const abas = criarPlanilha(montarExportacao(dados, opcoes));
    expect(abas.map((a) => a.sheet)).toEqual(['Diário', 'Dias', 'Habilidades', 'Semanal', 'Legenda']);
    const diario = abas[0].data;
    expect(diario).toHaveLength(1 + 17);
    const celulaDestacada = diario
      .flat()
      .find((c) => typeof c === 'object' && c && 'backgroundColor' in c && c.value === 3);
    expect(celulaDestacada).toBeTruthy();
    expect(abas[2].data).toHaveLength(1 + 2);
    expect(abas[3].data[1][2]).toBe('1 de 6');
    expect(abas[3].data[2]).toContain(1);
  });

  it('respeita o que foi escolhido em "Incluir"', () => {
    const abas = criarPlanilha(
      montarExportacao(dados, {
        ...opcoes,
        incluir: { registros: false, fechamento: false, notas: true, anotacoes: false },
      }),
    );
    expect(abas.map((a) => a.sheet)).toEqual(['Semanal', 'Legenda']);
    expect(abas[0].data[0]).toHaveLength(4);
  });

  it('gera um .xlsx válido', async () => {
    const { default: writeXlsxFile } = await import('write-excel-file/node');
    const buffer = await writeXlsxFile(criarPlanilha(montarExportacao(dados, opcoes))).toBuffer();
    expect(buffer.subarray(0, 2).toString()).toBe('PK');
  });
});

/** Valor de uma célula da planilha (objeto com `value` ou valor cru). */
function valor(c: unknown): unknown {
  return c && typeof c === 'object' && 'value' in c ? (c as { value: unknown }).value : c;
}

describe('H e habilidades do dia na exportação', () => {
  const semanaOpcoes: OpcoesExportacao = {
    periodo: { inicio: '2026-10-12', fim: '2026-10-18' },
    incluir: { registros: true, fechamento: false, notas: false, anotacoes: false },
    hoje: '2026-10-18',
    primeiroDia: '2026-10-12',
  };
  const doDia = {
    perfil: dados.perfil,
    comportamentos: [matar, ferir, drogas],
    fechamentos: [],
    dias: [
      // Dia novo, com comportamento e H sem resposta.
      { data: '2026-10-12', usoHabilidade: null, habilidades: [], criadoEm: T, atualizadoEm: T },
      // Dia só com habilidades, sem nenhum comportamento marcado.
      {
        data: '2026-10-14',
        usoHabilidade: null,
        habilidades: ['caminho-do-meio.validacao', 'caminho-do-meio.outra'],
        criadoEm: T,
        atualizadoEm: T,
      },
    ],
    registros: [
      registro({ data: '2026-10-12', comportamentoId: ferir.id, intensidade: 2, usoHabilidade: undefined }),
      // Dia antigo: H 3 e H 5 em dois comportamentos, DEAR num e MAN no outro.
      registro({
        data: '2026-10-13',
        comportamentoId: ferir.id,
        intensidade: 2,
        usoHabilidade: 3,
        habilidades: ['interpessoal.dear'],
      }),
      registro({
        data: '2026-10-13',
        comportamentoId: drogas.id,
        intensidade: 1,
        usoHabilidade: 5,
        habilidades: ['interpessoal.man'],
      }),
    ],
  } satisfies Dados;
  const modelo = montarExportacao(doDia, semanaOpcoes);
  const semana = modelo.semanas[0];
  const abas = criarPlanilha(modelo);
  const aba = (nome: string) => abas.find((a) => a.sheet === nome)?.data ?? [];
  const linhaDias = (data: string) => aba('Dias').find((r) => (valor(r[0]) as Date)?.toISOString?.().startsWith(data));
  const doc = criarDocumentoPdf(modelo);
  const grade = nos((doc.content as unknown[])[0]).find((n) => n['table'] && 'headerRows' in (n['table'] as object));
  const linhasGrade = ((grade?.['table'] as { body: Record<string, unknown>[][] }).body ?? []).slice(3);
  const hNaGrade = (i: number) => linhasGrade[i].at(-1)?.['text'];

  it('dia novo com H sem resposta: "–" no PDF e célula vazia na planilha, nunca 0', () => {
    expect(semana.linhas[0].usoHabilidade).toBeNull();
    expect(hNaGrade(0)).toBe('–');
    expect(linhaDias('2026-10-12')?.[3]).toBeNull();
    expect(linhaDias('2026-10-12')?.[4]).toEqual({ value: '', wrap: true });
  });

  it('dia antigo com H 3 e H 5, DEAR e MAN: H 5 e um único DEAR MAN no PDF e na planilha', () => {
    expect(semana.linhas[1]).toMatchObject({ usoHabilidade: 5, habilidades: ['interpessoal.dear-man'] });
    expect(hNaGrade(1)).toBe('5');
    expect(linhaDias('2026-10-13')?.[3]).toBe(5);
    expect(valor(linhaDias('2026-10-13')?.[4])).toBe('DEAR MAN');
    const habilidades = aba('Habilidades').filter((r) => r.includes('DEAR MAN'));
    expect(habilidades).toHaveLength(1);
    expect(habilidades[0].slice(2)).toEqual(['Efetividade Interpessoal', '', 'DEAR MAN']);
    const dearMan = semana.habilidades[1].subsecoes[0].habilidades.find((h) => h.nome === 'DEAR MAN');
    expect(dearMan?.usada).toEqual([false, true, false, false, false, false, false]);
  });

  it('dia só com habilidades aparece em "Dias" e no cartão de habilidades, com Caminho do Meio', () => {
    expect(valor(linhaDias('2026-10-14')?.[4])).toBe('Validação · Outra (Caminho do Meio)');
    const caminho = semana.habilidades[1].subsecoes[1];
    expect(caminho.nome).toBe('Caminho do Meio');
    expect(caminho.habilidades.find((h) => h.nome === 'Validação')?.usada[2]).toBe(true);
    expect(caminho.habilidades.find((h) => h.nome === 'Outra (Caminho do Meio)')?.usada[2]).toBe(true);
    expect(aba('Habilidades').map((r) => r.slice(2))).toContainEqual([
      'Efetividade Interpessoal',
      'Caminho do Meio',
      'Outra (Caminho do Meio)',
    ]);
    expect(semana.habilidadesMaisUsadas.map((h) => h.nome).sort()).toEqual([
      'DEAR MAN',
      'Outra (Caminho do Meio)',
      'Validação',
    ]);
  });

  it('PDF: coluna H por dia, legenda e rodapé do H, cartão com 4 módulos e o subgrupo Caminho do Meio', () => {
    const cabecalhos = nos(grade).map((n) => n['text']);
    expect(cabecalhos).toContain('H');
    expect(cabecalhos.filter((t) => t === 'I')).toHaveLength(3);
    expect(cabecalhos.filter((t) => t === 'A')).toHaveLength(3);
    const textos = nos(doc.content).map((n) => n['text']);
    expect(textos).toContain('Uso de habilidades no dia (H)');
    expect(textos).toContain('Habilidades marcadas em cada dia.');
    const rodape = (doc.footer as (p: number, t: number) => Content)(1, 2);
    expect(JSON.stringify(rodape)).toContain('H = uso de habilidades no dia (0–7) · – = sem resposta');
    expect(JSON.stringify(rodape)).toContain('A = agiu no impulso (S/N)');
    expect(JSON.stringify(rodape)).not.toContain('eguiu');

    const cartao = nos((doc.content as unknown[])[1]);
    expect(cartao.filter((n) => n['style'] === 'grupo').map((n) => n['text'])).toEqual([
      'ATENÇÃO PLENA',
      'EFETIVIDADE INTERPESSOAL',
      'REGULAÇÃO EMOCIONAL',
      'TOLERÂNCIA AO MAL-ESTAR',
    ]);
    const subgrupos = cartao.filter((n) => n['style'] === 'subgrupo');
    expect(subgrupos.map((n) => n['text'])).toEqual(['Caminho do Meio']);
    expect(subgrupos[0]['margin']).toEqual([8, 0, 0, 0]);
  });

  it('planilha: aba "Dias", "Habilidades" com Módulo e Subseção sem Item, "Diário" sem H e legenda do H', () => {
    expect(abas.map((a) => a.sheet)).toEqual(['Diário', 'Dias', 'Habilidades', 'Legenda']);
    expect(aba('Dias')[0].map(valor)).toEqual([
      'Data',
      'Dia',
      'Semana',
      'Uso de habilidades no dia (0–7)',
      'Habilidades marcadas',
    ]);
    expect(aba('Dias')).toHaveLength(1 + 7);
    expect(aba('Habilidades')[0].map(valor)).toEqual(['Data', 'Dia', 'Módulo', 'Subseção', 'Habilidade']);
    expect(aba('Diário')[0].map(valor)).toEqual([
      'Data',
      'Dia',
      'Semana',
      'Item',
      'Tipo',
      'Impulso (0–5)',
      'Agiu (S/N)',
    ]);
    expect(aba('Legenda').flat().map(valor)).toEqual(
      expect.arrayContaining(['Agiu (A)', 'S = agiu no impulso, N = não agiu.']),
    );
    expect(JSON.stringify(abas)).not.toContain('eguiu');
    expect(aba('Legenda').flat().map(valor)).toContain(
      'H = uso de habilidades no dia (0–7). Célula vazia = sem resposta.',
    );
  });

  it('gera o PDF e a planilha sem erro', async () => {
    const require = createRequire(import.meta.url);
    const pdfmake = require('pdfmake');
    const buffer: Buffer = await pdfmake.createPdf(doc).getBuffer();
    expect(buffer.toString('latin1').startsWith('%PDF')).toBe(true);
    const { default: writeXlsxFile } = await import('write-excel-file/node');
    expect((await writeXlsxFile(abas).toBuffer()).subarray(0, 2).toString()).toBe('PK');
  });
});

describe('linha marcada sem nota ou sem "agiu?" na exportação', () => {
  const opcoesSemana: OpcoesExportacao = {
    periodo: { inicio: '2026-10-12', fim: '2026-10-18' },
    incluir: { registros: true, fechamento: false, notas: false, anotacoes: false },
    hoje: '2026-10-18',
    primeiroDia: '2026-10-12',
  };
  const incompletos = {
    perfil: dados.perfil,
    comportamentos: [matar, ferir],
    fechamentos: [],
    dias: [],
    registros: [
      // Impulso 3 e "agiu?" sem resposta.
      registro({ data: '2026-10-12', comportamentoId: ferir.id, intensidade: 3, seguiu: null }),
      // Marcado sem nota.
      registro({ data: '2026-10-12', comportamentoId: matar.id, intensidade: null, seguiu: null }),
    ],
  } satisfies Dados;
  const modelo = montarExportacao(incompletos, opcoesSemana);
  const [colMatar, colFerir] = [0, 1];
  const segunda = modelo.semanas[0].linhas[0];

  it('o modelo guarda null (nunca 0 nem "N") e só destaca número ≥ limiar', () => {
    expect(segunda.preenchido).toBe(true);
    expect(segunda.celulas[colFerir]).toEqual({ i: 3, a: null, destaque: true });
    expect(segunda.celulas[colMatar]).toEqual({ i: null, a: null, destaque: false });
  });

  it('PDF: I = 3 e A vazio; sem nota, I e A vazios', () => {
    const doc = criarDocumentoPdf(modelo);
    const grade = nos((doc.content as unknown[])[0]).find((n) => n['table'] && 'headerRows' in (n['table'] as object));
    const linhas = (grade?.['table'] as { body: Record<string, unknown>[][] }).body.slice(3);
    const textos = linhas[0].map((c) => c['text']);
    // [rótulo, I matar, A matar, I ferir, A ferir, H]
    expect(textos.slice(1, 5)).toEqual(['', '', '3', '']);
  });

  it('planilha: célula vazia em Impulso e Agiu quando não há resposta', () => {
    const diario = criarPlanilha(modelo).find((a) => a.sheet === 'Diário')?.data ?? [];
    const linhas = diario.slice(1).map((r) => [r[3], valor(r[5]), r[6]]);
    expect(linhas).toEqual([
      ['Me matar', null, null],
      ['Me ferir', 3, null],
    ]);
  });
});

describe('anotações do dia na exportação', () => {
  const TEXTO = 'Reunião difícil.\nUsei o TIP no banheiro.';
  const LONGO = Array.from({ length: 40 }, (_, i) => `Linha ${i + 1} ${'texto '.repeat(15)}`).join('\n');
  const comAnotacoes: Dados = {
    ...dados,
    dias: [
      { data: '2026-10-13', concluidoEm: T, anotacao: TEXTO, criadoEm: T, atualizadoEm: T },
      { data: '2026-10-14', anotacao: '   ', criadoEm: T, atualizadoEm: T },
      { data: '2026-10-07', anotacao: LONGO, criadoEm: T, atualizadoEm: T },
    ],
  };
  const desligado = montarExportacao(comAnotacoes, opcoes);
  const ligado = montarExportacao(comAnotacoes, { ...opcoes, incluir: { ...opcoes.incluir, anotacoes: true } });

  it('desligado: o texto não entra no modelo, no PDF nem na planilha', () => {
    for (const artefato of [desligado, criarDocumentoPdf(desligado), criarPlanilha(desligado)]) {
      const json = JSON.stringify(artefato);
      expect(json).not.toContain('Reunião difícil');
      expect(json).not.toContain('Linha 1 ');
    }
    expect(desligado.dias.some((d) => 'anotacao' in d)).toBe(false);
    expect(desligado.semanas.every((s) => s.anotacoes.length === 0)).toBe(true);
    expect(JSON.stringify(criarDocumentoPdf(desligado))).not.toContain('Anotações do dia');
    const dias = criarPlanilha(desligado).find((a) => a.sheet === 'Dias');
    expect(dias?.data[0].map(valor)).not.toContain('Anotação do dia');
  });

  it('ligado: só dias com texto não vazio levam a anotação, como digitada', () => {
    expect(ligado.dias.filter((d) => d.anotacao).map((d) => [d.data, d.anotacao])).toEqual([
      ['2026-10-07', LONGO],
      ['2026-10-13', TEXTO],
    ]);
    expect(ligado.semanas.map((s) => s.anotacoes.map((a) => a.data))).toEqual([['2026-10-07'], ['2026-10-13']]);
    expect(ligado.semanas[1].anotacoes[0]).toEqual({ data: '2026-10-13', dia: 'Terça', texto: TEXTO });
  });

  it('PDF: bloco "Anotações do dia" na semana, com data e texto', () => {
    const doc = criarDocumentoPdf(ligado);
    const textos = nos(doc.content).map((n) => n['text']);
    expect(textos.filter((t) => t === 'Anotações do dia')).toHaveLength(2);
    expect(textos).toContain('Terça, 13/10/2026');
    expect(textos).toContain(TEXTO);
  });

  it('planilha: coluna "Anotação do dia" na aba "Dias"', () => {
    const dias = criarPlanilha(ligado).find((a) => a.sheet === 'Dias')?.data ?? [];
    const k = dias[0].map(valor).indexOf('Anotação do dia');
    expect(k).toBe(5);
    const porData = new Map(dias.slice(1).map((r) => [String(valor(r[0])), valor(r[k])]));
    expect([...porData.values()].filter(Boolean)).toHaveLength(2);
    expect([...porData.values()]).toContain(TEXTO);
  });

  it('só as anotações: a planilha ainda tem a aba "Dias" com a coluna', () => {
    const so = montarExportacao(comAnotacoes, {
      ...opcoes,
      incluir: { registros: false, fechamento: false, notas: false, anotacoes: true },
    });
    const abas = criarPlanilha(so);
    expect(abas.map((a) => a.sheet)).toEqual(['Dias', 'Legenda']);
    expect(abas[0].data[0].map(valor)).toEqual(['Data', 'Dia', 'Semana', 'Anotação do dia']);
  });

  it('PDF com texto longo e quebras de linha é gerado sem erro', async () => {
    const require = createRequire(import.meta.url);
    const pdfmake = require('pdfmake');
    const fontes = join(dirname(require.resolve('pdfmake/package.json')), 'build', 'fonts', 'Roboto');
    pdfmake.setFonts({
      Roboto: {
        normal: join(fontes, 'Roboto-Regular.ttf'),
        bold: join(fontes, 'Roboto-Medium.ttf'),
        italics: join(fontes, 'Roboto-Italic.ttf'),
        bolditalics: join(fontes, 'Roboto-MediumItalic.ttf'),
      },
    });
    pdfmake.setUrlAccessPolicy(() => false);
    pdfmake.setLocalAccessPolicy((caminho: string) => caminho.startsWith(fontes));
    const buffer: Buffer = await pdfmake.createPdf(criarDocumentoPdf(ligado)).getBuffer();
    expect(buffer.toString('latin1').startsWith('%PDF')).toBe(true);
  });
});
