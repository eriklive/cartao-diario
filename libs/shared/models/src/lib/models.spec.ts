import {
  ANOTACAO_MAX,
  BACKUP_SCHEMA_VERSION,
  BackupSchema,
  ComportamentoSchema,
  DataLocalSchema,
  DiaSchema,
  ENTRADAS_SESSAO,
  ESCALA_USO_HABILIDADE,
  IDS_HABILIDADE_LEGADOS,
  MODULOS_HABILIDADES,
  RegistroSchema,
  SUBSECOES_HABILIDADES,
  buscarHabilidade,
  canonizarHabilidade,
  canonizarHabilidades,
  nomeHabilidade,
} from '../index';

/** Ids do catálogo anterior (5 módulos), que podem estar gravados no aparelho ou em backups. */
const IDS_CATALOGO_ANTERIOR = [
  ...[
    'mente-sabia',
    'observe',
    'descreva',
    'participe',
    'nao-julgamento',
    'uma-coisa-por-vez',
    'ser-efetivo',
    'outra',
  ].map((s) => `atencao-plena.${s}`),
  ...['dialeticas', 'validacao', 'aumentar-comportamento', 'diminuir-comportamento', 'outra'].map(
    (s) => `caminho-do-meio.${s}`,
  ),
  ...[
    'tip',
    'distraindo-se',
    'autoacalmando-se',
    'melhore-o-momento',
    'aceitacao-radical',
    'estar-disposto',
    'meio-sorriso',
    'mindfulness-pensamentos',
    'outra',
  ].map((s) => `tolerancia.${s}`),
  ...[
    'verificar-fatos',
    'acao-oposta',
    'resolucao-problemas',
    'abc-saber',
    'construir-maestria',
    'antecipacao',
    'mindfulness-emocoes',
    'outra',
  ].map((s) => `regulacao.${s}`),
  ...['clarificando-objetivos', 'dear', 'man', 'give', 'fast', 'outra'].map((s) => `interpessoal.${s}`),
];

const agora = '2026-10-18T21:00:00.000Z';

describe('catálogos', () => {
  it('tem ids de habilidade únicos e no formato modulo.habilidade', () => {
    const ids = MODULOS_HABILIDADES.flatMap((m) => m.habilidades.map((h) => h.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+\.[a-z0-9-]+$/);
  });

  it('tem os 4 módulos na ordem do manual, cada um terminando em "Outra"', () => {
    expect(MODULOS_HABILIDADES.map((m) => m.nome)).toEqual([
      'Atenção Plena',
      'Efetividade Interpessoal',
      'Regulação Emocional',
      'Tolerância ao Mal-estar',
    ]);
    expect(MODULOS_HABILIDADES.map((m) => m.id)).not.toContain('caminho-do-meio');
    for (const m of MODULOS_HABILIDADES) expect(m.habilidades.at(-1)?.nome).toBe('Outra');
  });

  it('tem 36 habilidades com nome e 5 "Outra", na ordem da tabela RN2', () => {
    const todas = MODULOS_HABILIDADES.flatMap((m) => m.habilidades);
    expect(todas).toHaveLength(41);
    expect(todas.filter((h) => h.nome === 'Outra')).toHaveLength(5);
    const nomes = (moduloId: string) =>
      MODULOS_HABILIDADES.find((m) => m.id === moduloId)?.habilidades.map((h) => h.nome);
    expect(nomes('atencao-plena')).toEqual([
      'Mente Sábia',
      'Observe',
      'Descreva',
      'Participe',
      'Não julgamento',
      'Uma coisa por vez',
      'Ser efetivo',
      'Bondade amorosa',
      'Outra',
    ]);
    expect(nomes('interpessoal')).toEqual([
      'Clarificando objetivos',
      'DEAR MAN',
      'GIVE',
      'FAST',
      'Outra',
      'Dialética',
      'Validação',
      'Autovalidação',
      'Aumentar o comportamento',
      'Diminuir o comportamento',
      'Outra',
    ]);
    expect(nomes('regulacao')).toEqual([
      'Verificar os fatos',
      'Ação oposta',
      'Resolução de problemas',
      'Acumular emoções positivas',
      'Construir maestria',
      'Antecipação',
      'ABC SABER',
      'Mindfulness das emoções',
      'Outra',
    ]);
    expect(nomes('tolerancia')).toEqual([
      'STOP',
      'Prós e contras',
      'TIP',
      'Distraindo-se',
      'Autoacalmando-se',
      'IMPROVE',
      'Aceitação radical',
      'Voltar a mente',
      'Estar disposto',
      'Meio sorriso, mãos dispostas',
      'Mindfulness dos pensamentos',
      'Outra',
    ]);
  });

  it('põe Caminho do Meio como subseção de Efetividade Interpessoal, com os ids antigos', () => {
    const interpessoal = MODULOS_HABILIDADES.find((m) => m.id === 'interpessoal');
    const cm = interpessoal?.habilidades.filter((h) => h.subsecao === 'caminho-do-meio') ?? [];
    expect(cm.map((h) => h.id)).toEqual([
      'caminho-do-meio.dialeticas',
      'caminho-do-meio.validacao',
      'caminho-do-meio.autovalidacao',
      'caminho-do-meio.aumentar-comportamento',
      'caminho-do-meio.diminuir-comportamento',
      'caminho-do-meio.outra',
    ]);
    for (const h of cm) expect(h.moduloId).toBe('interpessoal');
    expect(SUBSECOES_HABILIDADES['caminho-do-meio']).toBe('Caminho do Meio');
    expect(interpessoal?.habilidades.findIndex((h) => h.subsecao)).toBe(5);
  });

  it('dá apelidos a todo item e marca novas, siglas e nomes antigos', () => {
    const todas = MODULOS_HABILIDADES.flatMap((m) => m.habilidades);
    for (const h of todas) expect(Array.isArray(h.apelidos)).toBe(true);
    expect(todas.filter((h) => h.nova).map((h) => h.nome)).toEqual([
      'Bondade amorosa',
      'Autovalidação',
      'Acumular emoções positivas',
      'STOP',
      'Prós e contras',
      'Voltar a mente',
    ]);
    expect(
      todas
        .filter((h) => h.idioma === 'en')
        .map((h) => h.nome)
        .sort(),
    ).toEqual(['DEAR MAN', 'FAST', 'GIVE', 'IMPROVE', 'STOP', 'TIP']);
    expect(buscarHabilidade('interpessoal.dear-man')?.nomesAntigos).toEqual(['DEAR', 'MAN']);
    expect(buscarHabilidade('regulacao.verificar-fatos')?.apelidos).toContain('Verificação dos fatos');
    expect(buscarHabilidade('tolerancia.melhore-o-momento')?.original).toBe('IMPROVE the moment');
  });

  it('continua dando nome a todo id do catálogo anterior', () => {
    expect(IDS_CATALOGO_ANTERIOR).toHaveLength(36);
    for (const id of IDS_CATALOGO_ANTERIOR) {
      expect(buscarHabilidade(id)).toBeDefined();
      expect(nomeHabilidade(id)).not.toBe(id);
    }
  });

  it('troca DEAR e MAN por DEAR MAN, sem duplicar e de forma idempotente', () => {
    expect(Object.keys(IDS_HABILIDADE_LEGADOS).sort()).toEqual(['interpessoal.dear', 'interpessoal.man']);
    expect(nomeHabilidade('interpessoal.dear')).toBe('DEAR MAN');
    expect(nomeHabilidade('interpessoal.man')).toBe('DEAR MAN');
    expect(buscarHabilidade('interpessoal.man')?.id).toBe('interpessoal.dear-man');
    expect(canonizarHabilidade('interpessoal.dear')).toBe('interpessoal.dear-man');
    expect(canonizarHabilidade('tolerancia.tip')).toBe('tolerancia.tip');
    expect(canonizarHabilidade('toString')).toBe('toString');
    expect(canonizarHabilidades(['interpessoal.dear', 'interpessoal.man'])).toEqual(['interpessoal.dear-man']);
    const misturado = ['tolerancia.tip', 'interpessoal.man', 'x.y', 'interpessoal.dear-man', 'interpessoal.dear'];
    const uma = canonizarHabilidades(misturado);
    expect(uma).toEqual(['tolerancia.tip', 'interpessoal.dear-man', 'x.y']);
    expect(canonizarHabilidades(uma)).toEqual(uma);
    expect(canonizarHabilidades([])).toEqual([]);
  });

  it('nomeia "Outra" com o módulo ou com Caminho do Meio e devolve ids desconhecidos como estão', () => {
    expect(nomeHabilidade('atencao-plena.mente-sabia')).toBe('Mente Sábia');
    expect(nomeHabilidade('atencao-plena.outra')).toBe('Outra (Atenção Plena)');
    expect(nomeHabilidade('interpessoal.outra')).toBe('Outra (Efetividade Interpessoal)');
    expect(nomeHabilidade('caminho-do-meio.outra')).toBe('Outra (Caminho do Meio)');
    expect(nomeHabilidade('regulacao.outra')).toBe('Outra (Regulação Emocional)');
    expect(nomeHabilidade('tolerancia.outra')).toBe('Outra (Tolerância ao Mal-estar)');
    expect(nomeHabilidade('x.y')).toBe('x.y');
    expect(buscarHabilidade('x.y')).toBeUndefined();
    expect(buscarHabilidade('tolerancia.tip')?.moduloId).toBe('tolerancia');
  });

  it('tem 8 níveis de H e 7 entradas em sessão', () => {
    expect(ESCALA_USO_HABILIDADE.map((e) => e.valor)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(ENTRADAS_SESSAO).toHaveLength(7);
  });
});

describe('schemas', () => {
  it('aceita só datas AAAA-MM-DD', () => {
    expect(DataLocalSchema.safeParse('2026-10-18').success).toBe(true);
    expect(DataLocalSchema.safeParse('2026-13-01').success).toBe(false);
    expect(DataLocalSchema.safeParse('18/10/2026').success).toBe(false);
  });

  it('valida comportamento e limita o nome', () => {
    const base = {
      id: crypto.randomUUID(),
      tipo: 'alvo',
      nome: '  Gastar demais ',
      ordem: 0,
      ativoDesde: '2026-10-12',
      criadoEm: agora,
      atualizadoEm: agora,
    };
    const ok = ComportamentoSchema.parse(base);
    expect(ok.nome).toBe('Gastar demais');
    expect(ComportamentoSchema.safeParse({ ...base, nome: '   ' }).success).toBe(false);
    expect(ComportamentoSchema.safeParse({ ...base, tipo: 'outro' }).success).toBe(false);
  });

  it('valida as faixas de I e H', () => {
    const base = {
      data: '2026-10-18',
      comportamentoId: crypto.randomUUID(),
      intensidade: 3,
      seguiu: false,
      usoHabilidade: 5,
      habilidades: ['atencao-plena.mente-sabia'],
      criadoEm: agora,
      atualizadoEm: agora,
    };
    expect(RegistroSchema.safeParse(base).success).toBe(true);
    expect(RegistroSchema.safeParse({ ...base, intensidade: 6 }).success).toBe(false);
    expect(RegistroSchema.safeParse({ ...base, usoHabilidade: 8 }).success).toBe(false);
    expect(RegistroSchema.safeParse({ ...base, intensidade: 2.5 }).success).toBe(false);
    // Linha marcada sem nota e "agiu?" sem resposta.
    expect(RegistroSchema.safeParse({ ...base, intensidade: null, seguiu: null }).success).toBe(true);
    expect(RegistroSchema.safeParse({ ...base, intensidade: undefined }).success).toBe(false);
  });

  it('aceita registro sem H nem habilidades (campos legados)', () => {
    const novo = {
      data: '2026-10-18',
      comportamentoId: crypto.randomUUID(),
      intensidade: 3,
      seguiu: false,
      criadoEm: agora,
      atualizadoEm: agora,
    };
    expect(RegistroSchema.safeParse(novo).success).toBe(true);
  });

  it('valida H, habilidades e anotação do dia', () => {
    const base = { data: '2026-10-18', criadoEm: agora, atualizadoEm: agora };
    expect(DiaSchema.safeParse(base).success).toBe(true);
    expect(DiaSchema.safeParse({ ...base, usoHabilidade: null, habilidades: [] }).success).toBe(true);
    expect(DiaSchema.safeParse({ ...base, usoHabilidade: 7, habilidades: ['tolerancia.tip'] }).success).toBe(true);
    expect(DiaSchema.safeParse({ ...base, usoHabilidade: 8 }).success).toBe(false);
    expect(DiaSchema.safeParse({ ...base, habilidades: ['TIP'] }).success).toBe(false);
    expect(DiaSchema.safeParse({ ...base, anotacao: 'x'.repeat(ANOTACAO_MAX) }).success).toBe(true);
    expect(DiaSchema.safeParse({ ...base, anotacao: 'x'.repeat(ANOTACAO_MAX + 1) }).success).toBe(false);
  });

  it('valida um backup vazio', () => {
    const backup = {
      app: 'cartao-diario',
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportadoEm: agora,
      dados: { perfil: null, comportamentos: [], dias: [], registros: [], fechamentos: [] },
    };
    expect(BackupSchema.safeParse(backup).success).toBe(true);
    expect(BackupSchema.safeParse({ ...backup, app: 'outro' }).success).toBe(false);
  });
});
