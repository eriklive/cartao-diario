/**
 * Explicações curtas das habilidades (feature #16, história #27).
 *
 * Textos próprios, escritos para o app: não copiam nem parafraseiam as fichas
 * do manual. Só os nomes e as letras das siglas vêm de lá. Tudo fica num
 * arquivo só para a revisão humana ler de uma vez.
 *
 * Molde (UX da #16, seção 8):
 * - `sigla` ("O que quer dizer"): só nas habilidades cujo nome é sigla.
 * - `paraQueServe`: 1 frase que começa com verbo no infinitivo.
 * - `quandoUsar`: 1 frase que começa com "Quando…" ou "Antes de…".
 * - Segunda pessoa, linguagem simples, neutra quanto a gênero, sem ordem e sem
 *   prometer resultado.
 */

export interface ExplicacaoHabilidade {
  /** "O que quer dizer": só para habilidades cujo nome é sigla. */
  sigla?: string;
  paraQueServe: string;
  quandoUsar: string;
  /** Habilidade de crise: mostra a linha de segurança e o CVV (RN11). */
  crise?: true;
  /** Mostra o aviso "Cuide da sua saúde" (RN12). */
  avisoSaude?: true;
}

/** Explicações por id canônico do catálogo (`MODULOS_HABILIDADES`), na ordem dele. "Outra" não tem. */
export const EXPLICACOES_HABILIDADES: Readonly<Record<string, ExplicacaoHabilidade>> = {
  /* Atenção Plena */
  'atencao-plena.mente-sabia': {
    paraQueServe:
      'Encontrar o ponto de equilíbrio entre o que você sente e o que você sabe, para decidir com mais clareza.',
    quandoUsar: 'Antes de uma decisão importante, ou quando só a emoção ou só a razão estão falando.',
  },
  'atencao-plena.observe': {
    paraQueServe: 'Perceber o que acontece dentro e fora de você, sem tentar mudar nem explicar.',
    quandoUsar: 'Quando a cabeça está acelerada e você quer voltar para o que está acontecendo agora.',
  },
  'atencao-plena.descreva': {
    paraQueServe: 'Colocar em palavras simples o que você percebeu, separando o fato da opinião sobre ele.',
    quandoUsar: 'Quando é difícil separar o que aconteceu do que você concluiu sobre isso.',
  },
  'atencao-plena.participe': {
    paraQueServe: 'Entrar de corpo inteiro no que você está fazendo, sem ficar se assistindo de fora.',
    quandoUsar: 'Quando você está numa atividade ou conversa e a cabeça insiste em ir para outro lugar.',
  },
  'atencao-plena.nao-julgamento': {
    paraQueServe: 'Olhar para o que aconteceu sem colar rótulos de bom ou ruim, certo ou errado.',
    quandoUsar: 'Quando críticas duras, a você ou a outras pessoas, estão aumentando o que você sente.',
  },
  'atencao-plena.uma-coisa-por-vez': {
    paraQueServe: 'Dar atenção inteira a uma tarefa ou a uma pessoa de cada vez.',
    quandoUsar: 'Quando você tenta fazer muitas coisas ao mesmo tempo ou a mente pula de preocupação em preocupação.',
  },
  'atencao-plena.ser-efetivo': {
    paraQueServe: 'Fazer o que funciona para chegar ao seu objetivo, mesmo quando a situação não parece justa.',
    quandoUsar: 'Quando a vontade de ter razão está atrapalhando o que você quer de verdade.',
  },
  'atencao-plena.bondade-amorosa': {
    paraQueServe: 'Cultivar desejos de bem para você e para outras pessoas, repetindo frases curtas com calma.',
    quandoUsar: 'Quando a raiva, a mágoa ou a autocrítica estão ocupando muito espaço.',
  },

  /* Efetividade Interpessoal */
  'interpessoal.clarificando-objetivos': {
    paraQueServe:
      'Descobrir o que mais importa numa conversa: conseguir o que você quer, cuidar da relação ou manter o respeito por si.',
    quandoUsar: 'Antes de uma conversa difícil, para escolher em que vale a pena insistir.',
  },
  'interpessoal.dear-man': {
    sigla: 'Descreva, Expresse, Afirme o que quer, Reforce, Mantenha o foco, Aparente confiança, Negocie.',
    paraQueServe: 'Pedir algo ou dizer não de um jeito claro, aumentando a chance de a outra pessoa ouvir.',
    quandoUsar: 'Quando o mais importante na conversa é conseguir o que você precisa.',
  },
  'interpessoal.give': {
    sigla:
      'G de gentle (gentileza), I de interested (interesse), V de validate (validar), E de easy manner (jeito leve).',
    paraQueServe: 'Cuidar da relação durante uma conversa, mostrando respeito e interesse pela outra pessoa.',
    quandoUsar: 'Quando manter o vínculo com alguém pesa tanto quanto o assunto da conversa.',
  },
  'interpessoal.fast': {
    sigla:
      'F de fair (justiça), A de apologies (sem pedir desculpas a mais), S de stick to values (seus valores), T de truthful (verdade).',
    paraQueServe: 'Manter o respeito por si numa conversa, sem abrir mão do que é importante para você.',
    quandoUsar: 'Quando há o risco de ceder demais ou de agir contra o que você acredita só para agradar.',
  },

  /* Efetividade Interpessoal · Caminho do Meio */
  'caminho-do-meio.dialeticas': {
    paraQueServe: 'Enxergar que dois lados de uma questão podem ter parte da verdade ao mesmo tempo.',
    quandoUsar: 'Quando você se pega pensando em tudo ou nada, sempre ou nunca.',
  },
  'caminho-do-meio.validacao': {
    paraQueServe:
      'Mostrar a outra pessoa que o que ela sente ou pensa faz sentido de algum jeito, mesmo sem concordar com tudo.',
    quandoUsar: 'Quando uma conversa está esquentando ou alguém próximo está sofrendo.',
  },
  'caminho-do-meio.autovalidacao': {
    paraQueServe: 'Reconhecer que o que você sente tem motivo, sem se criticar por sentir.',
    quandoUsar: 'Quando você se pega dizendo para si que é exagero ou bobagem sentir o que sente.',
  },
  'caminho-do-meio.aumentar-comportamento': {
    paraQueServe:
      'Fazer um comportamento desejado aparecer mais vezes, notando e valorizando cada vez que ele acontece.',
    quandoUsar: 'Quando você quer firmar um hábito novo, em você ou na convivência com alguém.',
  },
  'caminho-do-meio.diminuir-comportamento': {
    paraQueServe:
      'Fazer um comportamento indesejado aparecer menos, tirando o que o alimenta e oferecendo uma alternativa.',
    quandoUsar:
      'Quando um hábito, seu ou de alguém com quem você convive, está trazendo problemas e você quer que ele perca força.',
  },

  /* Regulação Emocional */
  'regulacao.verificar-fatos': {
    paraQueServe: 'Conferir se a emoção combina com o que de fato aconteceu, e não só com a sua interpretação.',
    quandoUsar: 'Quando uma emoção chega forte e você não tem certeza se entendeu bem a situação.',
  },
  'regulacao.acao-oposta': {
    paraQueServe: 'Agir ao contrário do que a emoção pede, quando seguir o impulso dela não ajuda.',
    quandoUsar: 'Quando a emoção não combina com os fatos ou obedecer a ela deixaria as coisas piores.',
  },
  'regulacao.resolucao-problemas': {
    paraQueServe: 'Encarar a situação que provoca a emoção, levantando opções e escolhendo um próximo passo.',
    quandoUsar: 'Quando a emoção faz sentido porque existe um problema real que dá para enfrentar.',
  },
  'regulacao.acumular-emocoes-positivas': {
    paraQueServe: 'Juntar momentos agradáveis no dia a dia e dar passos rumo ao que importa para você.',
    quandoUsar: 'Quando a rotina anda pesada e sobra pouco espaço para coisas boas.',
  },
  'regulacao.construir-maestria': {
    paraQueServe: 'Fazer, a cada dia, algo um pouco desafiador, para ganhar a sensação de que você dá conta.',
    quandoUsar: 'Quando o desânimo ou a sensação de incapacidade estão grandes.',
  },
  'regulacao.antecipacao': {
    paraQueServe: 'Ensaiar na imaginação como lidar com uma situação difícil antes que ela aconteça.',
    quandoUsar: 'Antes de um encontro, uma data ou uma conversa que você já sabe que vai mexer com você.',
  },
  'regulacao.abc-saber': {
    sigla:
      'Junta Acumular emoções positivas, Construir maestria e Antecipação com cuidados básicos do corpo, como saúde, alimentação, sono, exercício e distância de substâncias que alteram o humor.',
    paraQueServe: 'Deixar você menos vulnerável a emoções intensas, cuidando do corpo e da rotina.',
    quandoUsar: 'Quando cansaço, fome, dor ou noites mal dormidas estão deixando tudo mais difícil.',
  },
  'regulacao.mindfulness-emocoes': {
    paraQueServe: 'Notar a emoção no corpo e deixar que ela passe no tempo dela, sem brigar com ela nem aumentá-la.',
    quandoUsar: 'Quando dá vontade de fugir de uma emoção ou de ficar remoendo o que sente.',
  },

  /* Tolerância ao Mal-estar */
  'tolerancia.stop': {
    sigla:
      'S de stop (parar), T de take a step back (dar um passo atrás), O de observe (observar), P de proceed mindfully (seguir com atenção).',
    paraQueServe: 'Ganhar alguns segundos entre o impulso e a ação, para não agir no calor do momento.',
    quandoUsar: 'Quando você sente um impulso forte de fazer algo de que pode se arrepender.',
  },
  'tolerancia.pros-contras': {
    paraQueServe:
      'Comparar o que acontece se você seguir o impulso e se resistir a ele, pensando no agora e no depois.',
    quandoUsar: 'Antes de uma crise, ou quando um impulso volta muitas vezes e você quer lembrar por que resistir.',
  },
  'tolerancia.tip': {
    sigla: 'T de temperatura, I de exercício intenso, P de respiração pausada e relaxamento muscular pareado.',
    paraQueServe: 'Baixar rápido uma emoção muito forte, agindo pelo corpo.',
    quandoUsar: 'Quando a emoção está tão alta que fica difícil pensar ou usar outra habilidade.',
    crise: true,
    avisoSaude: true,
  },
  'tolerancia.distraindo-se': {
    paraQueServe: 'Tirar a atenção da dor por um tempo, com atividades, pessoas, tarefas ou outros pensamentos.',
    quandoUsar:
      'Quando a emoção está alta demais para lidar com o problema agora e você precisa atravessar as próximas horas.',
    crise: true,
  },
  'tolerancia.autoacalmando-se': {
    paraQueServe: 'Oferecer conforto a si pelos sentidos, com algo bom de ver, ouvir, cheirar, provar ou tocar.',
    quandoUsar: 'Quando a dor está forte e você precisa de um pouco de acolhimento agora.',
    crise: true,
  },
  'tolerancia.melhore-o-momento': {
    sigla:
      'Reúne jeitos de tornar o momento mais suportável, como imaginar um lugar seguro, buscar sentido no que dói, relaxar o corpo, focar numa coisa de cada vez, fazer uma pausa curta e se encorajar.',
    paraQueServe: 'Deixar um momento difícil um pouco mais leve enquanto ele não passa.',
    quandoUsar: 'Quando não dá para mudar a situação agora e você precisa atravessar o momento enquanto ele dura.',
    crise: true,
  },
  'tolerancia.aceitacao-radical': {
    paraQueServe:
      'Reconhecer de verdade uma realidade que não dá para mudar agora, sem precisar aprovar nem concordar com ela, para gastar menos energia brigando com ela.',
    quandoUsar: 'Quando você se pega repetindo que algo não era para ter acontecido.',
  },
  'tolerancia.voltar-a-mente': {
    paraQueServe: 'Escolher de novo o caminho da aceitação, cada vez que a mente volta a resistir.',
    quandoUsar: 'Quando você percebe que voltou a brigar com algo que já tinha decidido aceitar.',
  },
  'tolerancia.estar-disposto': {
    paraQueServe: 'Fazer o que a situação pede, de forma aberta, em vez de cruzar os braços ou tentar controlar tudo.',
    quandoUsar: 'Quando bate a vontade de desistir, de se fechar ou de forçar as coisas do seu jeito.',
  },
  'tolerancia.meio-sorriso': {
    paraQueServe: 'Usar o rosto e as mãos para dar ao corpo uma postura mais aberta diante do que está acontecendo.',
    quandoUsar: 'Quando você sente o corpo travar diante de algo difícil de aceitar.',
  },
  'tolerancia.mindfulness-pensamentos': {
    paraQueServe: 'Notar os pensamentos como pensamentos, e não como fatos, deixando que eles passem.',
    quandoUsar: 'Quando um pensamento ruim fica girando e parece uma verdade absoluta.',
  },
};

/** Uma frase por módulo e pela subseção Caminho do Meio (rascunhos da UX da #16, seção 8). */
export const FRASES_MODULOS: Readonly<Record<string, string>> = {
  'atencao-plena': 'Estar no agora, percebendo o que acontece, sem julgar.',
  interpessoal: 'Pedir, dizer não e cuidar das relações sem deixar de se respeitar.',
  'caminho-do-meio': 'Sair do tudo ou nada e achar o equilíbrio, com você e com os outros.',
  regulacao: 'Entender suas emoções e diminuir o sofrimento que elas trazem.',
  tolerancia: 'Atravessar momentos difíceis sem piorar a situação.',
};

/** Aviso de saúde do TIP (RN12). */
export const AVISO_SAUDE_TIP = {
  titulo: 'Cuide da sua saúde',
  texto:
    'Água gelada e exercício intenso podem não ser seguros para quem tem problema no coração, distúrbio alimentar ou outra condição de saúde. Nesse caso, converse antes com sua equipe de saúde.',
} as const;

/** Linha de segurança das habilidades de crise (RN11), acima do `cd-apoio-cvv`. */
export const LINHA_SEGURANCA_CRISE = 'Se você está em perigo agora, o plano combinado na terapia e o CVV vêm primeiro.';

/** Aviso geral do Guia de habilidades (RN16). */
export const AVISO_GERAL_GUIA = 'Estes textos ajudam a lembrar. Não substituem o que você aprende na terapia.';

/** Fonte, no fim do guia (RN4). `obra` vai em itálico. */
export const FONTE_GUIA = {
  antes: 'Baseado em Linehan, ',
  obra: 'Treinamento de habilidades em DBT',
  depois: ' (2ª ed.). Para aprofundar, use o material do seu grupo ou converse na terapia.',
} as const;

/**
 * Explicação de uma habilidade, só pelo id exato do catálogo. "Outra", ids
 * legados (`interpessoal.dear`, `interpessoal.man`) e desconhecidos devolvem
 * `undefined`: a tela esconde o (?) e nunca mostra estado vazio (RN13).
 */
export function explicacaoHabilidade(id: string): ExplicacaoHabilidade | undefined {
  return Object.hasOwn(EXPLICACOES_HABILIDADES, id) ? EXPLICACOES_HABILIDADES[id] : undefined;
}
