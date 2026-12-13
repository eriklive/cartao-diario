import { MODULOS_HABILIDADES, SUBSECOES_HABILIDADES } from './catalogos';
import {
  AVISO_GERAL_GUIA,
  AVISO_SAUDE_TIP,
  EXPLICACOES_HABILIDADES,
  FONTE_GUIA,
  FRASES_MODULOS,
  LINHA_SEGURANCA_CRISE,
  explicacaoHabilidade,
} from './explicacoes-habilidades';

const habilidades = MODULOS_HABILIDADES.flatMap((m) => m.habilidades);
const ehOutra = (id: string) => id.endsWith('.outra');
const comTexto = habilidades.filter((h) => !ehOutra(h.id));
const explicacoes = Object.entries(EXPLICACOES_HABILIDADES);

/** Frases de um texto: terminadas em ponto, exclamação ou interrogação. */
const frases = (texto: string) => texto.split(/(?<=[.!?])\s+/).filter(Boolean);

/** Todos os textos do arquivo, para as regras de linguagem. */
const todosOsTextos = [
  ...explicacoes.flatMap(([, e]) => [e.sigla, e.paraQueServe, e.quandoUsar].filter((t): t is string => !!t)),
  ...Object.values(FRASES_MODULOS),
  AVISO_SAUDE_TIP.titulo,
  AVISO_SAUDE_TIP.texto,
  LINHA_SEGURANCA_CRISE,
  AVISO_GERAL_GUIA,
  `${FONTE_GUIA.antes}${FONTE_GUIA.obra}${FONTE_GUIA.depois}`,
];

describe('explicações das habilidades', () => {
  it('toda habilidade do catálogo que não é "Outra" tem explicação, e nenhuma "Outra" tem (RN1, RN15)', () => {
    for (const h of comTexto) {
      const e = explicacaoHabilidade(h.id);
      expect(e, h.id).toBeDefined();
      expect(e?.paraQueServe, h.id).toBeTruthy();
      expect(e?.quandoUsar, h.id).toBeTruthy();
    }
    for (const h of habilidades.filter((x) => ehOutra(x.id))) expect(explicacaoHabilidade(h.id), h.id).toBeUndefined();
  });

  it('nenhum texto fica órfão: todo id de explicação existe no catálogo, na ordem dele', () => {
    const ids = new Set(habilidades.map((h) => h.id));
    for (const [id] of explicacoes) expect(ids.has(id), id).toBe(true);
    expect(explicacoes.map(([id]) => id)).toEqual(comTexto.map((h) => h.id));
  });

  it('ids legados, "Outra" e desconhecidos devolvem undefined (RN13)', () => {
    for (const id of ['interpessoal.dear', 'interpessoal.man', 'atencao-plena.outra', 'xyz.qualquer', 'toString', '']) {
      expect(explicacaoHabilidade(id), id).toBeUndefined();
    }
  });

  it('cada parte é uma frase terminada em ponto, até 350 caracteres, e o total tem de 2 a 4 frases (RN2)', () => {
    for (const [id, e] of explicacoes) {
      expect(frases(e.paraQueServe), `${id} paraQueServe`).toHaveLength(1);
      expect(frases(e.quandoUsar), `${id} quandoUsar`).toHaveLength(1);
      expect(e.paraQueServe.endsWith('.'), id).toBe(true);
      expect(e.quandoUsar.endsWith('.'), id).toBe(true);
      expect(e.paraQueServe.length + e.quandoUsar.length, id).toBeLessThanOrEqual(350);
      const total = [e.sigla, e.paraQueServe, e.quandoUsar].filter((t): t is string => !!t).flatMap(frases).length;
      expect(total, id).toBeGreaterThanOrEqual(2);
      expect(total, id).toBeLessThanOrEqual(4);
    }
  });

  it('segue o molde: "Para que serve" começa com verbo no infinitivo e "Quando usar" com "Quando" ou "Antes de"', () => {
    for (const [id, e] of explicacoes) {
      const verbo = e.paraQueServe.split(/[\s,]/)[0];
      expect(verbo, id).toMatch(/^[A-ZÀ-Ú][a-zà-ú]*(ar|er|ir|or)$/);
      expect(e.quandoUsar, id).toMatch(/^(Quando |Antes de )/);
    }
  });

  it('só as habilidades com nome de sigla têm "O que quer dizer"', () => {
    const siglas = ['TIP', 'STOP', 'DEAR MAN', 'GIVE', 'FAST', 'IMPROVE', 'ABC SABER'];
    for (const h of comTexto) {
      const e = EXPLICACOES_HABILIDADES[h.id];
      if (siglas.includes(h.nome)) {
        expect(e.sigla, h.id).toBeTruthy();
        expect(frases(e.sigla ?? ''), h.id).toHaveLength(1);
        expect(e.sigla?.endsWith('.'), h.id).toBe(true);
      } else {
        expect(e.sigla, h.id).toBeUndefined();
      }
    }
    expect(comTexto.filter((h) => siglas.includes(h.nome))).toHaveLength(siglas.length);
  });

  it('usa os exemplos da UX como estão (TIP, Mente Sábia, DEAR MAN)', () => {
    expect(EXPLICACOES_HABILIDADES['tolerancia.tip']).toMatchObject({
      sigla: 'T de temperatura, I de exercício intenso, P de respiração pausada e relaxamento muscular pareado.',
      paraQueServe: 'Baixar rápido uma emoção muito forte, agindo pelo corpo.',
      quandoUsar: 'Quando a emoção está tão alta que fica difícil pensar ou usar outra habilidade.',
    });
    expect(EXPLICACOES_HABILIDADES['atencao-plena.mente-sabia']).toEqual({
      paraQueServe:
        'Encontrar o ponto de equilíbrio entre o que você sente e o que você sabe, para decidir com mais clareza.',
      quandoUsar: 'Antes de uma decisão importante, ou quando só a emoção ou só a razão estão falando.',
    });
    expect(EXPLICACOES_HABILIDADES['interpessoal.dear-man']).toEqual({
      sigla: 'Descreva, Expresse, Afirme o que quer, Reforce, Mantenha o foco, Aparente confiança, Negocie.',
      paraQueServe: 'Pedir algo ou dizer não de um jeito claro, aumentando a chance de a outra pessoa ouvir.',
      quandoUsar: 'Quando o mais importante na conversa é conseguir o que você precisa.',
    });
  });

  it('ABC SABER cita Construir maestria e Antecipação sem repetir os textos delas', () => {
    const abc = EXPLICACOES_HABILIDADES['regulacao.abc-saber'];
    const textoAbc = [abc.sigla, abc.paraQueServe, abc.quandoUsar].join(' ');
    expect(textoAbc).toContain('Construir maestria');
    expect(textoAbc).toContain('Antecipação');
    for (const id of ['regulacao.construir-maestria', 'regulacao.antecipacao']) {
      const e = EXPLICACOES_HABILIDADES[id];
      expect(textoAbc).not.toContain(e.paraQueServe);
      expect(textoAbc).not.toContain(e.quandoUsar);
    }
  });

  it('crise só em TIP, Distraindo-se, Autoacalmando-se e IMPROVE; aviso de saúde só no TIP (RN11, RN12)', () => {
    const crise = explicacoes.filter(([, e]) => e.crise).map(([id]) => id);
    expect(crise.sort()).toEqual(
      [
        'tolerancia.autoacalmando-se',
        'tolerancia.distraindo-se',
        'tolerancia.melhore-o-momento',
        'tolerancia.tip',
      ].sort(),
    );
    expect(explicacoes.filter(([, e]) => e.avisoSaude).map(([id]) => id)).toEqual(['tolerancia.tip']);
  });

  it('tem frase para os 4 módulos e para a subseção Caminho do Meio, e nada além', () => {
    const esperados = [...MODULOS_HABILIDADES.map((m) => m.id), ...Object.keys(SUBSECOES_HABILIDADES)];
    expect(Object.keys(FRASES_MODULOS).sort()).toEqual(esperados.sort());
    for (const [id, frase] of Object.entries(FRASES_MODULOS)) {
      expect(frases(frase), id).toHaveLength(1);
      expect(frase.endsWith('.'), id).toBe(true);
    }
  });

  it('os textos fixos são os da UX', () => {
    expect(AVISO_SAUDE_TIP.titulo).toBe('Cuide da sua saúde');
    expect(AVISO_SAUDE_TIP.texto).toBe(
      'Água gelada e exercício intenso podem não ser seguros para quem tem problema no coração, distúrbio alimentar ou outra condição de saúde. Nesse caso, converse antes com sua equipe de saúde.',
    );
    expect(LINHA_SEGURANCA_CRISE).toBe(
      'Se você está em perigo agora, o plano combinado na terapia e o CVV vêm primeiro.',
    );
    expect(AVISO_GERAL_GUIA).toBe('Estes textos ajudam a lembrar. Não substituem o que você aprende na terapia.');
    expect(`${FONTE_GUIA.antes}${FONTE_GUIA.obra}${FONTE_GUIA.depois}`).toBe(
      'Baseado em Linehan, Treinamento de habilidades em DBT (2ª ed.). Para aprofundar, use o material do seu grupo ou converse na terapia.',
    );
  });

  it('nenhum texto usa termos proibidos (obrigação, promessa de resultado)', () => {
    const proibidos: [string, RegExp][] = [
      ['você deveria', /\bvocê deveria\b/i],
      ['deve (obrigação)', /\bdev(e|em|eria|eriam|ia|iam)\b/i],
      ['tem que', /\btem que\b/i],
      ['precisa (ordem)', /\bvocê precisa\s+(usar|fazer|aceitar|parar)\b/i],
      ['resolve', /\bresolv(e|em|er[áa]?)\b/i],
      ['cura', /\bcur(a|am|ar[áa]?)\b/i],
      ['garante', /\bgarant(e|em|ido|ida)\b/i],
      ['sempre funciona', /\bsempre funciona\b/i],
    ];
    for (const texto of todosOsTextos) {
      for (const [termo, regex] of proibidos) expect(regex.test(texto), `"${termo}" em: ${texto}`).toBe(false);
    }
  });

  it('a linguagem é neutra quanto a gênero ao falar de quem usa o app', () => {
    const marcados =
      /\b(sozinh[oa]|cansad[oa]|calmo|preparad[oa]|pront[oa]|presa|preso|tens[oa]|obrigad[oa]|você mesm[oa]|el[ea] mesm[oa])\b/i;
    for (const texto of todosOsTextos) expect(marcados.test(texto), texto).toBe(false);
  });
});
