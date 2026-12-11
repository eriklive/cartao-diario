/** Comportamentos-alvo ativos ao mesmo tempo, como no cartão de papel. */
export const LIMITE_ALVOS = 7;

/** Quantos dias para trás ainda dá para preencher. */
export const JANELA_EDICAO_DIAS = 6;

/** Intensidade de "Me matar" a partir da qual o apoio aparece em destaque. */
export const LIMIAR_APOIO = 4;

/** Intensidade destacada nas exportações. */
export const LIMIAR_DESTAQUE = 3;

/** Nível de uso a partir do qual a pessoa escolhe quais habilidades usou. */
export const USO_MINIMO_PARA_HABILIDADES = 4;

export const INTENSIDADE_MAX = 5;
export const USO_HABILIDADE_MAX = 7;
export const ENTRADA_SESSAO_MAX = 5;
export const PROGRESSO_MIN = -3;
export const PROGRESSO_MAX = 3;

export const CHAVES_IMPULSO = ['me-matar', 'me-ferir', 'usar-drogas'] as const;
export type ChaveImpulso = (typeof CHAVES_IMPULSO)[number];

export const IMPULSOS_FIXOS: readonly { chave: ChaveImpulso; nome: string }[] = [
  { chave: 'me-matar', nome: 'Me matar' },
  { chave: 'me-ferir', nome: 'Me ferir' },
  { chave: 'usar-drogas', nome: 'Usar drogas' },
];

/** Escala H (uso de habilidades), 0 a 7, com rótulo completo e curto. */
export const ESCALA_USO_HABILIDADE: readonly { valor: number; rotulo: string; curto: string }[] = [
  { valor: 0, rotulo: 'Não pensei', curto: 'Não pensei' },
  { valor: 1, rotulo: 'Pensei, não usei, não quis usar', curto: 'Pensei, não usei, não quis' },
  { valor: 2, rotulo: 'Pensei, não usei, mas gostaria', curto: 'Pensei, não usei, gostaria' },
  { valor: 3, rotulo: 'Tentei, mas não consegui usar', curto: 'Tentei, não consegui' },
  { valor: 4, rotulo: 'Tentei, usei, mas não funcionou', curto: 'Tentei, usei, não funcionou' },
  { valor: 5, rotulo: 'Tentei, usei, ajudaram', curto: 'Tentei, usei, ajudaram' },
  { valor: 6, rotulo: 'Usei automaticamente, não ajudou', curto: 'Automático, não ajudou' },
  { valor: 7, rotulo: 'Usei automaticamente, ajudou', curto: 'Automático, ajudou' },
];

export const ENTRADAS_SESSAO = [
  { id: 'deixar-terapia', rotulo: 'Impulso de deixar a terapia' },
  { id: 'fazer-melhor', rotulo: 'Acredito que posso fazer melhor' },
  { id: 'faltar-sessao', rotulo: 'Impulso de faltar na sessão' },
  { id: 'ocultar-mentir', rotulo: 'Impulso de ocultar / mentir' },
  { id: 'emocoes', rotulo: 'Emoções' },
  { id: 'acoes', rotulo: 'Ações' },
  { id: 'pensamentos', rotulo: 'Pensamentos' },
] as const;
export type EntradaSessaoId = (typeof ENTRADAS_SESSAO)[number]['id'];
export const IDS_ENTRADAS_SESSAO = ENTRADAS_SESSAO.map((e) => e.id) as [EntradaSessaoId, ...EntradaSessaoId[]];

export type SubsecaoHabilidadeId = 'caminho-do-meio';

export interface Habilidade {
  /** `modulo.habilidade`, estável: é o que fica gravado. O prefixo é histórico e pode não coincidir com `moduloId`. */
  id: string;
  /** Nome principal, o que aparece na tela e na exportação. */
  nome: string;
  moduloId: string;
  /** Nome no manual em inglês (para conferência e para as explicações). */
  original?: string;
  /** Sinônimos que a busca reconhece (pode ser vazio). */
  apelidos: readonly string[];
  /** Nomes usados em versões anteriores do app, para a folha "O que mudou". */
  nomesAntigos?: readonly string[];
  /** Habilidade que entrou com o catálogo do manual. */
  nova?: true;
  subsecao?: SubsecaoHabilidadeId;
  /** Sigla lida como palavra em inglês (`lang="en"`). */
  idioma?: 'en';
}

export interface ModuloHabilidades {
  id: string;
  nome: string;
  habilidades: readonly Habilidade[];
}

export const SUBSECOES_HABILIDADES: Readonly<Record<SubsecaoHabilidadeId, string>> = {
  'caminho-do-meio': 'Caminho do Meio',
};

type DefinicaoHabilidade = Omit<Habilidade, 'id' | 'moduloId' | 'apelidos'> & {
  /** Slug depois do ponto; o prefixo é o do módulo, salvo em `prefixo`. */
  slug: string;
  prefixo?: string;
  apelidos?: readonly string[];
};

function modulo(id: string, nome: string, habilidades: DefinicaoHabilidade[]): ModuloHabilidades {
  return {
    id,
    nome,
    habilidades: habilidades.map(({ slug, prefixo, apelidos, ...resto }) => ({
      ...resto,
      id: `${prefixo ?? id}.${slug}`,
      moduloId: id,
      apelidos: apelidos ?? [],
    })),
  };
}

const outra: DefinicaoHabilidade = { slug: 'outra', nome: 'Outra' };
const caminhoDoMeio = (d: DefinicaoHabilidade): DefinicaoHabilidade => ({
  ...d,
  prefixo: 'caminho-do-meio',
  subsecao: 'caminho-do-meio',
});

/** Catálogo do manual de DBT (2ª ed.), na ordem do cartão. Tabela RN2 da feature #15. */
export const MODULOS_HABILIDADES: readonly ModuloHabilidades[] = [
  modulo('atencao-plena', 'Atenção Plena', [
    { slug: 'mente-sabia', nome: 'Mente Sábia', original: 'Wise Mind' },
    { slug: 'observe', nome: 'Observe', original: 'Observe', apelidos: ['Observar'] },
    { slug: 'descreva', nome: 'Descreva', original: 'Describe', apelidos: ['Descrever'] },
    { slug: 'participe', nome: 'Participe', original: 'Participate', apelidos: ['Participar'] },
    {
      slug: 'nao-julgamento',
      nome: 'Não julgamento',
      original: 'Nonjudgmentally',
      apelidos: ['Postura não julgadora'],
    },
    {
      slug: 'uma-coisa-por-vez',
      nome: 'Uma coisa por vez',
      original: 'One-mindfully',
      apelidos: ['Uma coisa de cada vez'],
    },
    { slug: 'ser-efetivo', nome: 'Ser efetivo', original: 'Effectively', apelidos: ['Efetividade'] },
    { slug: 'bondade-amorosa', nome: 'Bondade amorosa', original: 'Loving kindness', nova: true },
    outra,
  ]),
  modulo('interpessoal', 'Efetividade Interpessoal', [
    {
      slug: 'clarificando-objetivos',
      nome: 'Clarificando objetivos',
      original: 'Clarifying priorities',
      apelidos: ['Prioridades'],
    },
    {
      slug: 'dear-man',
      nome: 'DEAR MAN',
      original: 'DEAR MAN',
      apelidos: ['DEAR', 'MAN'],
      nomesAntigos: ['DEAR', 'MAN'],
      idioma: 'en',
    },
    { slug: 'give', nome: 'GIVE', original: 'GIVE', idioma: 'en' },
    { slug: 'fast', nome: 'FAST', original: 'FAST', idioma: 'en' },
    outra,
    caminhoDoMeio({
      slug: 'dialeticas',
      nome: 'Dialética',
      original: 'Dialectics',
      apelidos: ['Dialéticas'],
      nomesAntigos: ['Dialéticas'],
    }),
    caminhoDoMeio({
      slug: 'validacao',
      nome: 'Validação',
      original: 'Validation (of others)',
      apelidos: ['Validar o outro'],
    }),
    caminhoDoMeio({
      slug: 'autovalidacao',
      nome: 'Autovalidação',
      original: 'Self-validation',
      apelidos: ['Validar a si'],
      nova: true,
    }),
    caminhoDoMeio({
      slug: 'aumentar-comportamento',
      nome: 'Aumentar o comportamento',
      original: 'Behavior change: increase',
      apelidos: ['Reforço comportamental', 'Reforço'],
      nomesAntigos: ['Reforço comportamental'],
    }),
    caminhoDoMeio({
      slug: 'diminuir-comportamento',
      nome: 'Diminuir o comportamento',
      original: 'Behavior change: decrease',
      apelidos: ['Punição comportamental', 'Extinção'],
      nomesAntigos: ['Punição comportamental'],
    }),
    caminhoDoMeio(outra),
  ]),
  modulo('regulacao', 'Regulação Emocional', [
    {
      slug: 'verificar-fatos',
      nome: 'Verificar os fatos',
      original: 'Check the facts',
      apelidos: ['Verificação dos fatos'],
      nomesAntigos: ['Verificação dos fatos'],
    },
    { slug: 'acao-oposta', nome: 'Ação oposta', original: 'Opposite action' },
    { slug: 'resolucao-problemas', nome: 'Resolução de problemas', original: 'Problem solving' },
    {
      slug: 'acumular-emocoes-positivas',
      nome: 'Acumular emoções positivas',
      original: 'Accumulate positive emotions',
      apelidos: ['Acumular positivas'],
      nova: true,
    },
    { slug: 'construir-maestria', nome: 'Construir maestria', original: 'Build mastery' },
    { slug: 'antecipacao', nome: 'Antecipação', original: 'Cope ahead', apelidos: ['Antecipar-se', 'Cope ahead'] },
    { slug: 'abc-saber', nome: 'ABC SABER', original: 'ABC PLEASE', apelidos: ['PLEASE', 'ABC PLEASE'] },
    {
      slug: 'mindfulness-emocoes',
      nome: 'Mindfulness das emoções',
      original: 'Mindfulness of current emotions',
      apelidos: ['Atenção às emoções'],
    },
    outra,
  ]),
  modulo('tolerancia', 'Tolerância ao Mal-estar', [
    { slug: 'stop', nome: 'STOP', original: 'STOP', apelidos: ['PARE'], nova: true, idioma: 'en' },
    { slug: 'pros-contras', nome: 'Prós e contras', original: 'Pros and cons', nova: true },
    { slug: 'tip', nome: 'TIP', original: 'TIP', idioma: 'en' },
    {
      slug: 'distraindo-se',
      nome: 'Distraindo-se',
      original: 'Distract (Wise Mind ACCEPTS)',
      apelidos: ['ACCEPTS', 'Distrair-se'],
    },
    {
      slug: 'autoacalmando-se',
      nome: 'Autoacalmando-se',
      original: 'Self-soothe',
      apelidos: ['Acalmar-se', 'Autoacalmar-se'],
    },
    {
      slug: 'melhore-o-momento',
      nome: 'IMPROVE',
      original: 'IMPROVE the moment',
      apelidos: ['Melhore o momento'],
      nomesAntigos: ['Melhore o Momento'],
      idioma: 'en',
    },
    { slug: 'aceitacao-radical', nome: 'Aceitação radical', original: 'Radical acceptance' },
    {
      slug: 'voltar-a-mente',
      nome: 'Voltar a mente',
      original: 'Turning the mind',
      apelidos: ['Virar a mente'],
      nova: true,
    },
    { slug: 'estar-disposto', nome: 'Estar disposto', original: 'Willingness', apelidos: ['Disposição'] },
    { slug: 'meio-sorriso', nome: 'Meio sorriso, mãos dispostas', original: 'Half-smiling and willing hands' },
    {
      slug: 'mindfulness-pensamentos',
      nome: 'Mindfulness dos pensamentos',
      original: 'Mindfulness of current thoughts',
      apelidos: ['Atenção aos pensamentos'],
      nomesAntigos: ['Atenção aos pensamentos'],
    },
    outra,
  ]),
];

/**
 * Ids que já foram gravados e mudaram (RN7): o valor é o id canônico.
 * Única troca de id do catálogo: DEAR e MAN viraram DEAR MAN.
 */
export const IDS_HABILIDADE_LEGADOS: Readonly<Record<string, string>> = {
  'interpessoal.dear': 'interpessoal.dear-man',
  'interpessoal.man': 'interpessoal.dear-man',
};

/** Troca um id legado pelo canônico; os demais (inclusive desconhecidos) voltam como estão. */
export function canonizarHabilidade(id: string): string {
  return Object.hasOwn(IDS_HABILIDADE_LEGADOS, id) ? IDS_HABILIDADE_LEGADOS[id] : id;
}

/** Canoniza e remove duplicados, mantendo a ordem da primeira ocorrência. Idempotente. */
export function canonizarHabilidades(ids: readonly string[]): string[] {
  return [...new Set(ids.map(canonizarHabilidade))];
}

const HABILIDADES_POR_ID = new Map<string, Habilidade>(
  MODULOS_HABILIDADES.flatMap((m) => m.habilidades.map((h) => [h.id, h] as const)),
);
const MODULOS_POR_ID = new Map(MODULOS_HABILIDADES.map((m) => [m.id, m] as const));

/** Habilidade do catálogo; ids legados resolvem pelo canônico. */
export function buscarHabilidade(id: string): Habilidade | undefined {
  return HABILIDADES_POR_ID.get(canonizarHabilidade(id));
}

/**
 * Nome para exibir; "Outra" leva o módulo (ou a subseção) junto, como no papel.
 * Ids legados aparecem com o nome atual; ids desconhecidos aparecem como estão (RN6).
 */
export function nomeHabilidade(id: string): string {
  const h = buscarHabilidade(id);
  if (!h) return id;
  if (h.id.endsWith('.outra')) {
    const grupo = h.subsecao ? SUBSECOES_HABILIDADES[h.subsecao] : MODULOS_POR_ID.get(h.moduloId)?.nome;
    return `Outra (${grupo ?? h.moduloId})`;
  }
  return h.nome;
}
