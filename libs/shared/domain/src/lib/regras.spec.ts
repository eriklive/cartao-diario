import type { Comportamento, Dia, Registro } from '@cartao/shared/models';
import {
  alvosAtivos,
  comportamentosDoPeriodo,
  impulsosVisiveis,
  podeAdicionarAlvo,
  podeOcultar,
  resumoComportamentos,
  proximaOrdem,
  validarNomeComportamento,
  visiveisNoDia,
} from './comportamentos';
import { estadoDaLinha, exigeApoio, normalizarResposta, podeResponderSeguiu, resumirResposta } from './registro';
import {
  diaConsolidado,
  diaPreenchido,
  diasPendentes,
  faixaDaSemana,
  incompletasDoDia,
  frequencia,
  habilidadesMaisUsadas,
  indexar,
  listarSemanas,
  maiorImpulso,
  podeEditarDia,
  tituloDoDia,
  ultimoDiaPreenchido,
} from './resumos';
import { periodoExportacao, semanasDoPeriodo } from './periodos';

const T = '2026-10-18T21:00:00.000Z';

function comportamento(p: Partial<Comportamento> & Pick<Comportamento, 'nome'>): Comportamento {
  return {
    id: crypto.randomUUID(),
    tipo: 'alvo',
    ordem: 0,
    ativoDesde: '2026-10-01',
    criadoEm: T,
    atualizadoEm: T,
    ...p,
  };
}

function registro(p: Partial<Registro> & Pick<Registro, 'data' | 'comportamentoId'>): Registro {
  return { intensidade: 2, seguiu: false, usoHabilidade: 0, habilidades: [], criadoEm: T, atualizadoEm: T, ...p };
}

describe('regras do formulário', () => {
  it('intensidade 0 zera "seguiu" e não apaga H nem habilidades legados', () => {
    expect(
      normalizarResposta({ intensidade: 0, seguiu: true, usoHabilidade: 7, habilidades: ['tolerancia.tip'] }),
    ).toEqual({ intensidade: 0, seguiu: false, usoHabilidade: 7, habilidades: ['tolerancia.tip'] });
    expect(normalizarResposta({ intensidade: 0, seguiu: true })).toEqual({ intensidade: 0, seguiu: false });
  });

  it('não corta habilidades por H (H não bloqueia mais a lista)', () => {
    const r = { intensidade: 3, seguiu: true, habilidades: ['interpessoal.dear', 'interpessoal.man'] };
    expect(normalizarResposta({ ...r, usoHabilidade: 2 })).toEqual({ ...r, usoHabilidade: 2 });
    expect(normalizarResposta({ ...r, usoHabilidade: 0 }).habilidades).toEqual(r.habilidades);
  });

  it('libera "seguiu" só com impulso', () => {
    expect(podeResponderSeguiu({ intensidade: 0 })).toBe(false);
    expect(podeResponderSeguiu({ intensidade: null })).toBe(false);
    expect(podeResponderSeguiu({ intensidade: 1 })).toBe(true);
  });

  it('sem nota força "agiu?" sem resposta; com nota > 0 o "agiu?" pode ficar sem resposta', () => {
    expect(normalizarResposta({ intensidade: null, seguiu: true })).toEqual({ intensidade: null, seguiu: null });
    expect(normalizarResposta({ intensidade: null, seguiu: false })).toEqual({ intensidade: null, seguiu: null });
    expect(normalizarResposta({ intensidade: 0, seguiu: null })).toEqual({ intensidade: 0, seguiu: false });
    expect(normalizarResposta({ intensidade: 3, seguiu: null })).toEqual({ intensidade: 3, seguiu: null });
    const legado = { intensidade: null, seguiu: true, usoHabilidade: 5, habilidades: ['tolerancia.tip'] };
    expect(normalizarResposta(legado)).toEqual({ ...legado, seguiu: null });
  });

  it('classifica a linha marcada: sem nota, sem ação ou completa', () => {
    expect(estadoDaLinha({ intensidade: null, seguiu: null })).toBe('sem-nota');
    expect(estadoDaLinha({ intensidade: 3, seguiu: null })).toBe('sem-acao');
    expect(estadoDaLinha({ intensidade: 3, seguiu: true })).toBe('completa');
    expect(estadoDaLinha({ intensidade: 3, seguiu: false })).toBe('completa');
    expect(estadoDaLinha({ intensidade: 0, seguiu: false })).toBe('completa');
  });

  it('mostra apoio só para "Me matar" com intensidade 4 ou mais', () => {
    expect(exigeApoio({ intensidade: 4 }, { chave: 'me-matar' })).toBe(true);
    expect(exigeApoio({ intensidade: 3 }, { chave: 'me-matar' })).toBe(false);
    expect(exigeApoio({ intensidade: 5 }, { chave: 'me-ferir' })).toBe(false);
    expect(exigeApoio({ intensidade: 5 }, {})).toBe(false);
    expect(exigeApoio({ intensidade: null }, { chave: 'me-matar' })).toBe(false);
  });

  it('resume a resposta para a lista do dia, sem citar H nem habilidades (são do dia)', () => {
    expect(resumirResposta(undefined)).toBe('Não registrado · conta como 0');
    expect(resumirResposta({ intensidade: null, seguiu: null })).toBe('Sem nota ainda');
    expect(resumirResposta({ intensidade: 0, seguiu: false })).toBe('Impulso 0');
    expect(resumirResposta({ intensidade: 4, seguiu: null })).toBe('Impulso 4');
    const legado = registro({
      data: '2026-10-15',
      comportamentoId: 'c1',
      intensidade: 3,
      usoHabilidade: 5,
      habilidades: ['a.b', 'c.d'],
    });
    expect(resumirResposta(legado)).toBe('Impulso 3 · agiu: Não');
    const comH = registro({
      data: '2026-10-15',
      comportamentoId: 'c1',
      intensidade: 1,
      seguiu: true,
      usoHabilidade: 2,
    });
    expect(resumirResposta(comH)).toBe('Impulso 1 · agiu: Sim');
    expect(resumirResposta({ intensidade: 2, seguiu: false })).toBe('Impulso 2 · agiu: Não');
  });
});

describe('comportamentos', () => {
  const matar = comportamento({ nome: 'Me matar', tipo: 'impulso', chave: 'me-matar', ordem: 0 });
  const ferir = comportamento({ nome: 'Me ferir', tipo: 'impulso', chave: 'me-ferir', ordem: 1 });
  const alvo1 = comportamento({ nome: 'Gastar demais', ordem: 0 });
  const alvoNovo = comportamento({ nome: 'Isolar-me', ordem: 1, ativoDesde: '2026-10-16' });
  const arquivado = comportamento({ nome: 'Brigar', ordem: 2, arquivadoEm: '2026-10-10' });
  const removido = comportamento({ nome: 'Apagado', ordem: 3, removidoEm: T });
  const todos = [alvoNovo, arquivado, alvo1, ferir, removido, matar];

  it('lista impulsos antes dos alvos e respeita ativoDesde', () => {
    expect(visiveisNoDia(todos, '2026-10-15').map((c) => c.nome)).toEqual(['Me matar', 'Me ferir', 'Gastar demais']);
    expect(visiveisNoDia(todos, '2026-10-16').map((c) => c.nome)).toContain('Isolar-me');
  });

  it('mostra um arquivado só no dia em que ele tem resposta', () => {
    expect(visiveisNoDia(todos, '2026-10-05', new Set([arquivado.id])).map((c) => c.nome)).toContain('Brigar');
    expect(visiveisNoDia(todos, '2026-10-05').map((c) => c.nome)).not.toContain('Brigar');
  });

  it('limita a 7 alvos ativos', () => {
    expect(alvosAtivos(todos).map((c) => c.nome)).toEqual(['Gastar demais', 'Isolar-me']);
    const sete = Array.from({ length: 7 }, (_, i) => comportamento({ nome: `A${i}`, ordem: i }));
    expect(podeAdicionarAlvo(sete)).toBe(false);
    expect(podeAdicionarAlvo(sete.slice(1))).toBe(true);
    expect(podeAdicionarAlvo([...sete.slice(1), { ...sete[0], arquivadoEm: '2026-10-10' }])).toBe(true);
  });

  it('inclui no período quem estava ativo ou tem resposta', () => {
    const nomes = comportamentosDoPeriodo(todos, [], '2026-10-12', '2026-10-18').map((c) => c.nome);
    expect(nomes).toEqual(['Me matar', 'Me ferir', 'Gastar demais', 'Isolar-me']);
    const comResposta = comportamentosDoPeriodo(
      todos,
      [registro({ data: '2026-10-13', comportamentoId: arquivado.id })],
      '2026-10-12',
      '2026-10-18',
    );
    expect(comResposta.map((c) => c.nome)).toContain('Brigar');
    expect(comportamentosDoPeriodo(todos, [], '2026-10-05', '2026-10-11').map((c) => c.nome)).toContain('Brigar');
  });

  describe('"Usar drogas" oculto', () => {
    const drogas = comportamento({ nome: 'Usar drogas', tipo: 'impulso', chave: 'usar-drogas', ordem: 2 });
    const oculto = { ...drogas, ocultoEm: T };
    const lista = [matar, ferir, oculto, alvo1];

    it('só "Usar drogas" pode ser ocultado', () => {
      expect(podeOcultar(drogas)).toBe(true);
      expect(podeOcultar(matar)).toBe(false);
      expect(podeOcultar(ferir)).toBe(false);
      expect(podeOcultar(alvo1)).toBe(false);
    });

    it('some do dia sem registro dele e aparece no dia que já tem', () => {
      expect(visiveisNoDia(lista, '2026-10-15').map((c) => c.nome)).toEqual(['Me matar', 'Me ferir', 'Gastar demais']);
      expect(visiveisNoDia(lista, '2026-10-15', new Set([oculto.id])).map((c) => c.nome)).toContain('Usar drogas');
      expect(visiveisNoDia([matar, ferir, drogas], '2026-10-15').map((c) => c.nome)).toContain('Usar drogas');
    });

    it('ocultoEm em Me matar ou Me ferir não esconde nada (segurança clínica)', () => {
      const forcado = [
        { ...matar, ocultoEm: T },
        { ...ferir, ocultoEm: T },
      ];
      expect(visiveisNoDia(forcado, '2026-10-15').map((c) => c.nome)).toEqual(['Me matar', 'Me ferir']);
      expect(comportamentosDoPeriodo(forcado, [], '2026-10-12', '2026-10-18')).toHaveLength(2);
    });

    it('na exportação, a coluna só aparece na semana com registro dele', () => {
      const registros = [registro({ data: '2026-10-07', comportamentoId: oculto.id })];
      const comRegistro = comportamentosDoPeriodo(lista, registros, '2026-10-05', '2026-10-11').map((c) => c.nome);
      const semRegistro = comportamentosDoPeriodo(lista, registros, '2026-10-12', '2026-10-18').map((c) => c.nome);
      expect(comRegistro).toContain('Usar drogas');
      expect(semRegistro).not.toContain('Usar drogas');
      // Registro removido não conta.
      const removidoReg = [{ ...registros[0], removidoEm: T }];
      expect(comportamentosDoPeriodo(lista, removidoReg, '2026-10-05', '2026-10-11').map((c) => c.nome)).not.toContain(
        'Usar drogas',
      );
    });

    it('impulsos visíveis e resumo de Ajustes', () => {
      expect(impulsosVisiveis(lista).map((c) => c.nome)).toEqual(['Me matar', 'Me ferir']);
      expect(resumoComportamentos(lista)).toBe('2 impulsos · 1 comportamento-alvo · 1 oculto');
      expect(resumoComportamentos([matar, ferir, drogas, alvo1, alvoNovo])).toBe('3 impulsos · 2 comportamentos-alvo');
    });
  });

  it('valida nomes vazios e repetidos', () => {
    expect(validarNomeComportamento('  ', todos)).toBe('Dê um nome');
    expect(validarNomeComportamento('gastar DEMAIS', todos)).toBe('Já existe um comportamento com esse nome');
    expect(validarNomeComportamento('Gastar demais', todos, alvo1.id)).toBeNull();
    expect(validarNomeComportamento('Apagado', todos)).toBeNull();
    expect(proximaOrdem(todos, 'alvo')).toBe(4);
  });
});

describe('resumos', () => {
  const ferir = comportamento({ nome: 'Me ferir', tipo: 'impulso', chave: 'me-ferir' });
  const drogas = comportamento({ nome: 'Usar drogas', tipo: 'impulso', chave: 'usar-drogas', ordem: 1 });
  const registros: Registro[] = [
    registro({
      data: '2026-10-12',
      comportamentoId: ferir.id,
      intensidade: 2,
      usoHabilidade: 5,
      habilidades: ['atencao-plena.mente-sabia'],
    }),
    registro({
      data: '2026-10-14',
      comportamentoId: ferir.id,
      intensidade: 4,
      usoHabilidade: 4,
      habilidades: ['atencao-plena.mente-sabia', 'tolerancia.tip'],
    }),
    registro({ data: '2026-10-15', comportamentoId: drogas.id, intensidade: 4 }),
    registro({ data: '2026-10-16', comportamentoId: drogas.id, intensidade: 5, removidoEm: T }),
  ];
  const dias: Dia[] = [{ data: '2026-10-17', concluidoEm: T, criadoEm: T, atualizadoEm: T }];
  const indice = indexar(dias, registros);

  it('considera preenchido o dia concluído ou com resposta, ignorando lápides', () => {
    expect(diaPreenchido(indice, '2026-10-12')).toBe(true);
    expect(diaPreenchido(indice, '2026-10-17')).toBe(true);
    expect(diaPreenchido(indice, '2026-10-16')).toBe(false);
    expect(diaPreenchido(indice, '2026-10-13')).toBe(false);
    expect(ultimoDiaPreenchido(indice)).toBe('2026-10-17');
  });

  it('linha marcada sem nota conta como dia preenchido, entra nas incompletas e fica fora do maior impulso', () => {
    const semNota = registro({ data: '2026-10-13', comportamentoId: ferir.id, intensidade: null, seguiu: null });
    const semAcao = registro({ data: '2026-10-13', comportamentoId: drogas.id, intensidade: 5, seguiu: null });
    const comLegado = registro({
      data: '2026-10-13',
      comportamentoId: 'c3',
      intensidade: null,
      seguiu: null,
      usoHabilidade: 7,
      habilidades: ['tolerancia.tip'],
    });
    const i = indexar([], [semNota]);
    expect(diaPreenchido(i, '2026-10-13')).toBe(true);
    expect(incompletasDoDia(i, '2026-10-13')).toBe(1);
    expect(maiorImpulso([semNota], [ferir])).toBeNull();

    const i2 = indexar([], [semNota, semAcao, ...registros]);
    expect(incompletasDoDia(i2, '2026-10-13')).toBe(2);
    expect(incompletasDoDia(i2, '2026-10-12')).toBe(0);
    expect(maiorImpulso([semNota, semAcao], [ferir, drogas])).toMatchObject({ intensidade: 5 });
    // H legado de linha sem nota não entra no maior H do dia antigo (como impulso 0).
    expect(diaConsolidado(indexar([], [comLegado]), '2026-10-13').usoHabilidade).toBeNull();
  });

  it('conta a frequência sem punir hoje nem os dias antes do início', () => {
    expect(frequencia(indice, '2026-10-12', '2026-10-18', '2026-10-18', '2026-10-01')).toEqual({
      preenchidos: 4,
      total: 6,
      faltaram: ['2026-10-13', '2026-10-16'],
    });
    expect(frequencia(indice, '2026-10-12', '2026-10-18', '2026-10-18', '2026-10-14').total).toBe(4);
  });

  it('monta a faixa da semana', () => {
    const faixa = faixaDaSemana('2026-10-12', '2026-10-16', indice, '2026-10-01');
    expect(faixa.map((d) => d.preenchido)).toEqual([true, false, true, true, false, true, false]);
    expect(faixa[4].ehHoje).toBe(true);
    expect(faixa[5].futuro).toBe(true);
    expect(faixa[0].editavel).toBe(true);
  });

  it('lista os dias pendentes dentro da janela de edição', () => {
    expect(diasPendentes(indice, '2026-10-18', '2026-10-01')).toEqual(['2026-10-13', '2026-10-16', '2026-10-18']);
    expect(diasPendentes(indice, '2026-10-18', '2026-10-18')).toEqual(['2026-10-18']);
  });

  it('acha o maior impulso (o primeiro em caso de empate) e as habilidades mais usadas', () => {
    expect(maiorImpulso(registros, [ferir, drogas])).toMatchObject({ intensidade: 4, data: '2026-10-14' });
    expect(habilidadesMaisUsadas(indice, '2026-10-12', '2026-10-18')).toEqual([
      { id: 'atencao-plena.mente-sabia', nome: 'Mente Sábia', dias: 2 },
      { id: 'tolerancia.tip', nome: 'TIP', dias: 1 },
    ]);
    expect(habilidadesMaisUsadas(indice, '2026-10-13', '2026-10-18')).toHaveLength(2);
    expect(habilidadesMaisUsadas(indice, '2026-10-15', '2026-10-18')).toEqual([]);
  });

  it('conta habilidades do dia (modelo novo) e dos dias antigos, uma vez por dia', () => {
    const doDia = indexar(
      [
        ...dias,
        // Modelo novo: vale o dia, mesmo com legado nos registros.
        { data: '2026-10-14', habilidades: ['tolerancia.tip'], usoHabilidade: 5, criadoEm: T, atualizadoEm: T },
        { data: '2026-10-15', habilidades: ['interpessoal.dear', 'tolerancia.tip'], criadoEm: T, atualizadoEm: T },
      ],
      registros,
    );
    expect(habilidadesMaisUsadas(doDia, '2026-10-12', '2026-10-18')).toEqual([
      { id: 'tolerancia.tip', nome: 'TIP', dias: 2 },
      { id: 'interpessoal.dear-man', nome: 'DEAR MAN', dias: 1 },
      { id: 'atencao-plena.mente-sabia', nome: 'Mente Sábia', dias: 1 },
    ]);
  });

  it('canoniza ids legados: DEAR e MAN no mesmo dia contam um dia de DEAR MAN', () => {
    const a = comportamento({ nome: 'A' });
    const b = comportamento({ nome: 'B' });
    const i = indexar(
      [],
      [
        registro({ data: '2026-10-20', comportamentoId: a.id, habilidades: ['interpessoal.dear'] }),
        registro({ data: '2026-10-20', comportamentoId: b.id, habilidades: ['interpessoal.man', 'tolerancia.tip'] }),
        registro({ data: '2026-10-21', comportamentoId: a.id, habilidades: ['interpessoal.man'] }),
      ],
    );
    expect(habilidadesMaisUsadas(i, '2026-10-19', '2026-10-25')).toEqual([
      { id: 'interpessoal.dear-man', nome: 'DEAR MAN', dias: 2 },
      { id: 'tolerancia.tip', nome: 'TIP', dias: 1 },
    ]);
  });

  it('considera preenchido o dia só com anotação, só com habilidade ou só com H', () => {
    const base = { criadoEm: T, atualizadoEm: T };
    const i = indexar(
      [
        { ...base, data: '2026-10-20', anotacao: 'Dia difícil' },
        { ...base, data: '2026-10-21', habilidades: ['tolerancia.tip'] },
        { ...base, data: '2026-10-22', usoHabilidade: 0, habilidades: [] },
        { ...base, data: '2026-10-23', anotacao: '   ', usoHabilidade: null, habilidades: [] },
        { ...base, data: '2026-10-24', anotacao: 'apagado', removidoEm: T },
      ],
      [],
    );
    expect(diaPreenchido(i, '2026-10-20')).toBe(true);
    expect(diaPreenchido(i, '2026-10-21')).toBe(true);
    expect(diaPreenchido(i, '2026-10-22')).toBe(true);
    expect(diaPreenchido(i, '2026-10-23')).toBe(false);
    expect(diaPreenchido(i, '2026-10-24')).toBe(false);
    expect(ultimoDiaPreenchido(i)).toBe('2026-10-22');
  });

  it('limita a edição a 6 dias para trás e nada no futuro', () => {
    expect(podeEditarDia('2026-10-12', '2026-10-18')).toBe(true);
    expect(podeEditarDia('2026-10-11', '2026-10-18')).toBe(false);
    expect(podeEditarDia('2026-10-19', '2026-10-18')).toBe(false);
  });

  it('dá título ao dia', () => {
    expect(tituloDoDia('2026-10-18', '2026-10-18')).toBe('Como foi hoje?');
    expect(tituloDoDia('2026-10-17', '2026-10-18')).toBe('Como foi ontem?');
    expect(tituloDoDia('2026-10-14', '2026-10-18')).toBe('Como foi na quarta?');
    expect(tituloDoDia('2026-10-11', '2026-10-18')).toBe('Como foi no domingo?');
  });

  it('lista semanas e períodos', () => {
    expect(listarSemanas('2026-09-30', '2026-10-18')).toEqual(['2026-10-12', '2026-10-05', '2026-09-28']);
    expect(periodoExportacao('semana', '2026-10-18', '2026-09-01')).toEqual({
      inicio: '2026-10-12',
      fim: '2026-10-18',
    });
    expect(periodoExportacao('quatro-semanas', '2026-10-18', '2026-09-01').inicio).toBe('2026-09-21');
    expect(periodoExportacao('tudo', '2026-10-18', '2026-09-01').inicio).toBe('2026-09-01');
    expect(semanasDoPeriodo({ inicio: '2026-09-30', fim: '2026-10-13' })).toEqual([
      '2026-09-28',
      '2026-10-05',
      '2026-10-12',
    ]);
  });
});
