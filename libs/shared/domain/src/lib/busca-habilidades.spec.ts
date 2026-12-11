import { buscarHabilidades, normalizarBusca } from './busca-habilidades';

const nomes = (texto: string) => buscarHabilidades(texto).map((r) => r.habilidade.nome);

describe('normalizarBusca', () => {
  it('tira acento, passa a minúsculas e colapsa espaços e pontuação', () => {
    expect(normalizarBusca('  Atenção   aos PENSAMENTOS ')).toBe('atencao aos pensamentos');
    expect(normalizarBusca('REFORÇO')).toBe('reforco');
    expect(normalizarBusca('Meio sorriso, mãos dispostas')).toBe('meio sorriso maos dispostas');
    expect(normalizarBusca('Distraindo-se')).toBe('distraindo se');
    expect(normalizarBusca('   ')).toBe('');
  });
});

describe('buscarHabilidades', () => {
  it('texto vazio devolve lista vazia', () => {
    expect(buscarHabilidades('')).toEqual([]);
    expect(buscarHabilidades('  ')).toEqual([]);
  });

  // Os 22 nomes do cartão que a pessoa usa hoje (pedido #13).
  it.each([
    ['Resolução de problemas', 'Resolução de problemas'],
    ['Validação', 'Validação'],
    ['Mindfulness das emoções', 'Mindfulness das emoções'],
    ['ABC SABER', 'ABC SABER'],
    ['FAST', 'FAST'],
    ['Construir Maestria', 'Construir maestria'],
    ['Atenção aos pensamentos', 'Mindfulness dos pensamentos'],
    ['Aceitação Radical', 'Aceitação radical'],
    ['Distraindo-se', 'Distraindo-se'],
    ['DEAR MAN', 'DEAR MAN'],
    ['Antecipação', 'Antecipação'],
    ['Punição comportamental', 'Diminuir o comportamento'],
    ['Observe', 'Observe'],
    ['Verificação dos fatos', 'Verificar os fatos'],
    ['Meio sorriso mãos dispostas', 'Meio sorriso, mãos dispostas'],
    ['Mente Sábia', 'Mente Sábia'],
    ['TIP', 'TIP'],
    ['Ação oposta', 'Ação oposta'],
    ['Reforço comportamental', 'Aumentar o comportamento'],
    ['GIVE', 'GIVE'],
    ['IMPROVE', 'IMPROVE'],
    ['Uma coisa por vez', 'Uma coisa por vez'],
  ])('acha "%s" do cartão da pessoa como "%s"', (texto, esperado) => {
    expect(nomes(texto)).toContain(esperado);
  });

  it('"atenção aos pensamentos" acha só Mindfulness dos pensamentos, pelo apelido', () => {
    const r = buscarHabilidades('atenção aos pensamentos');
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ motivo: 'apelido', termo: 'Atenção aos pensamentos' });
    expect(r[0].habilidade).toMatchObject({ nome: 'Mindfulness dos pensamentos', moduloId: 'tolerancia' });
  });

  it('ignora acento e caixa: "REFORCO" acha Aumentar o comportamento', () => {
    const r = buscarHabilidades('REFORCO');
    expect(r.map((x) => x.habilidade.nome)).toEqual(['Aumentar o comportamento']);
    expect(r[0]).toMatchObject({ motivo: 'apelido', termo: 'Reforço comportamental' });
  });

  it('"dear" acha um único DEAR MAN, pelo nome', () => {
    const r = buscarHabilidades('dear');
    expect(r.map((x) => x.habilidade.id)).toEqual(['interpessoal.dear-man']);
    expect(r[0].motivo).toBe('nome');
    expect(r[0].termo).toBeUndefined();
  });

  it('"cope ahead" acha Antecipação pelo nome em inglês', () => {
    const r = buscarHabilidades('cope ahead');
    expect(r.map((x) => x.habilidade.nome)).toEqual(['Antecipação']);
    expect(r[0]).toMatchObject({ motivo: 'original', termo: 'Cope ahead' });
  });

  it('"PLEASE" acha ABC SABER', () => {
    expect(nomes('PLEASE')).toEqual(['ABC SABER']);
  });

  it('só o nome em inglês: "check the facts" acha Verificar os fatos com o termo em inglês', () => {
    expect(buscarHabilidades('check the facts')).toEqual([
      expect.objectContaining({ motivo: 'original', termo: 'Check the facts' }),
    ]);
    expect(nomes('wise mind')).toEqual(['Mente Sábia', 'Distraindo-se']);
  });

  it('com várias palavras, todas precisam aparecer no mesmo campo, em qualquer parte', () => {
    expect(nomes('aten pens')).toEqual(['Mindfulness dos pensamentos']);
    expect(nomes('aten emoc')).toEqual(['Mindfulness das emoções']);
    expect(nomes('tip dear')).toEqual([]);
  });

  it('devolve na ordem do catálogo', () => {
    expect(nomes('mindfulness')).toEqual(['Mindfulness das emoções', 'Mindfulness dos pensamentos']);
  });

  it('"Outra" só entra quando o texto bate com "outra"', () => {
    expect(nomes('o')).not.toContain('Outra');
    expect(nomes('ou')).not.toContain('Outra');
    const outras = buscarHabilidades('outra').map((r) => r.habilidade.id);
    expect(outras).toEqual([
      'atencao-plena.outra',
      'interpessoal.outra',
      'caminho-do-meio.outra',
      'regulacao.outra',
      'tolerancia.outra',
    ]);
    expect(buscarHabilidades('OUT').filter((r) => r.habilidade.id.endsWith('.outra'))).toHaveLength(5);
  });

  it('sem resultado devolve lista vazia', () => {
    expect(buscarHabilidades('respiração quadrada')).toEqual([]);
  });
});
