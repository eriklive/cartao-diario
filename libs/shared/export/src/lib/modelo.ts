import {
  MODULOS_HABILIDADES,
  SUBSECOES_HABILIDADES,
  buscarHabilidade,
  nomeHabilidade,
  type Comportamento,
  type Dados,
  type DataLocal,
  type Fechamento,
  type Habilidade,
  type Registro,
  type TipoComportamento,
  LIMIAR_DESTAQUE,
} from '@cartao/shared/models';
import {
  NOMES_DIAS,
  NOMES_DIAS_CURTOS,
  comportamentosDoPeriodo,
  naOrdemDoCatalogo,
  estaOculto,
  diaConsolidado,
  diaDaSemana,
  diaPreenchido,
  diasDaSemana,
  fimDaSemana,
  frequencia,
  habilidadesMaisUsadas,
  indexar,
  maiorData,
  menorData,
  registrosDoPeriodo,
  semanaIso,
  semanasDoPeriodo,
  somarDias,
  ultimoDiaPreenchido,
  type Frequencia,
  type Periodo,
  type UsoDeHabilidade,
} from '@cartao/shared/domain';

export type FormatoExportacao = 'pdf' | 'xlsx';

export interface Inclusoes {
  /** Impulsos, comportamentos-alvo e habilidades usadas. */
  registros: boolean;
  fechamento: boolean;
  /** Anotações para o terapeuta (do fechamento semanal). */
  notas: boolean;
  /**
   * Anotações do dia (o diário da pessoa). Só saem do aparelho com esta opção
   * ligada; a tela Exportar sempre abre com ela desligada (RN14 da #14).
   */
  anotacoes: boolean;
}

/** Anotação de um dia, para o bloco "Anotações do dia" do PDF. */
export interface AnotacaoDoDia {
  data: DataLocal;
  dia: string;
  /** Texto como digitado (quebras de linha mantidas). */
  texto: string;
}

export interface OpcoesExportacao {
  periodo: Periodo;
  incluir: Inclusoes;
  hoje: DataLocal;
  /** Primeiro dia de uso do app: antes dele, nada conta como falta. */
  primeiroDia: DataLocal;
}

export interface Coluna {
  id: string;
  nome: string;
  tipo: TipoComportamento;
}

/**
 * I · A de um item num dia. A célula `null` = sem dado (dia não preenchido ou
 * item inativo). Dentro da célula, `i`/`a` `null` = marcado sem nota ou
 * "agiu?" sem resposta: sai em branco, nunca 0 nem "N". H é do dia (`LinhaDia`).
 */
export interface CelulaIah {
  i: number | null;
  a: 'S' | 'N' | null;
  destaque: boolean;
}

export interface LinhaDia {
  data: DataLocal;
  dia: string;
  diaCurto: string;
  preenchido: boolean;
  /** Fora do período exportado, futuro ou antes do primeiro uso. */
  foraDoPeriodo: boolean;
  celulas: (CelulaIah | null)[];
  /** H do dia (0–7); `null` = sem resposta (ou dia fora do período). Nunca 0 por falta. */
  usoHabilidade: number | null;
  /** Habilidades marcadas no dia (ids canônicos, `consolidarDia`). */
  habilidades: string[];
}

export interface HabilidadeNaSemana {
  id: string;
  /** Nome para exibir ("Outra" leva o grupo: "Outra (Caminho do Meio)"). */
  nome: string;
  /** Uma posição por dia (segunda a domingo). */
  usada: boolean[];
}

export interface SubsecaoNaSemana {
  /** `null` = parte do módulo sem subseção; senão, o nome da subseção ("Caminho do Meio"). */
  nome: string | null;
  habilidades: HabilidadeNaSemana[];
}

export interface ModuloNaSemana {
  modulo: string;
  subsecoes: SubsecaoNaSemana[];
}

export interface CartaoSemanal {
  semanaInicio: DataLocal;
  semanaFim: DataLocal;
  semanaIso: number;
  colunas: Coluna[];
  linhas: LinhaDia[];
  frequencia: Frequencia;
  habilidadesMaisUsadas: UsoDeHabilidade[];
  /** Os 4 módulos do manual; Caminho do Meio como subseção de Efetividade Interpessoal. */
  habilidades: ModuloNaSemana[];
  fechamento: Fechamento | null;
  /** Dias da semana com anotação, em ordem; vazio sem `incluir.anotacoes`. */
  anotacoes: AnotacaoDoDia[];
}

export interface LinhaRegistro {
  data: DataLocal;
  dia: string;
  semanaIso: number;
  item: string;
  tipo: TipoComportamento;
  /** `null` = marcado sem nota (em branco). */
  intensidade: number | null;
  /** `null` = "agiu?" sem resposta (em branco). */
  seguiu: 'S' | 'N' | null;
  destaque: boolean;
}

/** Um dia do período dentro do uso, com H e habilidades do dia (aba "Dias" da planilha). */
export interface LinhaDiaExportada {
  data: DataLocal;
  dia: string;
  semanaIso: number;
  /** `null` = sem resposta. */
  usoHabilidade: number | null;
  /** Ids canônicos, na ordem do catálogo. */
  habilidadeIds: string[];
  /** Nomes para exibir, na mesma ordem de `habilidadeIds`. */
  habilidades: string[];
  /** Só com `incluir.anotacoes` e texto não vazio. */
  anotacao?: string;
}

export interface ModeloExportacao {
  nome: string;
  periodo: Periodo;
  hoje: DataLocal;
  incluir: Inclusoes;
  ultimoRegistro: DataLocal | null;
  semanas: CartaoSemanal[];
  /** Uma linha por dia preenchido × item visível naquele dia (itens sem resposta contam 0). */
  linhas: LinhaRegistro[];
  /** Uma linha por dia do período dentro do uso (do primeiro dia até hoje). */
  dias: LinhaDiaExportada[];
}

function celula(r: Registro | undefined): CelulaIah {
  if (!r) return { i: 0, a: 'N', destaque: false };
  return {
    i: r.intensidade,
    a: r.seguiu === null ? null : r.seguiu ? 'S' : 'N',
    destaque: r.intensidade !== null && r.intensidade >= LIMIAR_DESTAQUE,
  };
}

/** Separa as habilidades do módulo pela subseção, na ordem do catálogo (a parte sem subseção primeiro). */
function porSubsecao(habilidades: readonly Habilidade[]): { nome: string | null; habilidades: Habilidade[] }[] {
  const partes = [{ nome: null as string | null, habilidades: habilidades.filter((h) => !h.subsecao) }];
  for (const [id, nome] of Object.entries(SUBSECOES_HABILIDADES)) {
    const daSubsecao = habilidades.filter((h) => h.subsecao === id);
    if (daSubsecao.length) partes.push({ nome, habilidades: daSubsecao });
  }
  return partes;
}

/** Célula do dia: com resposta, ou ativo naquele dia. "Usar drogas" oculto só tem célula onde tem resposta. */
function ativoNoDia(c: Comportamento, data: DataLocal, temResposta: boolean): boolean {
  return temResposta || (c.ativoDesde <= data && (!c.arquivadoEm || c.arquivadoEm > data) && !estaOculto(c));
}

export function montarExportacao(dados: Dados, opcoes: OpcoesExportacao): ModeloExportacao {
  const { periodo, hoje, primeiroDia } = opcoes;
  const indice = indexar(dados.dias, dados.registros);
  // Sem a opção, o texto nem entra no modelo (não há como vazar no PDF nem na planilha).
  const anotacaoDe = (data: DataLocal): string | undefined => {
    if (!opcoes.incluir.anotacoes) return undefined;
    const texto = indice.diasPorData.get(data)?.anotacao;
    return texto?.trim() ? texto : undefined;
  };
  const fechamentos = new Map(dados.fechamentos.filter((f) => !f.removidoEm).map((f) => [f.semanaInicio, f]));
  const dentro = (d: DataLocal) => d >= periodo.inicio && d <= periodo.fim && d <= hoje && d >= primeiroDia;

  const semanas = semanasDoPeriodo(periodo).map((semanaInicio): CartaoSemanal => {
    const semanaFim = fimDaSemana(semanaInicio);
    const registrosSemana = registrosDoPeriodo(indice, semanaInicio, semanaFim).filter((r) => dentro(r.data));
    const comportamentos = comportamentosDoPeriodo(dados.comportamentos, registrosSemana, semanaInicio, semanaFim);
    const dias = diasDaSemana(semanaInicio);

    const linhas = dias.map((data): LinhaDia => {
      const fora = !dentro(data);
      const preenchido = !fora && diaPreenchido(indice, data);
      const doDia = new Map(registrosSemana.filter((r) => r.data === data).map((r) => [r.comportamentoId, r]));
      const consolidado = fora ? null : diaConsolidado(indice, data);
      return {
        data,
        dia: NOMES_DIAS[diaDaSemana(data)],
        diaCurto: NOMES_DIAS_CURTOS[diaDaSemana(data)],
        preenchido,
        foraDoPeriodo: fora,
        celulas: comportamentos.map((c) =>
          preenchido && ativoNoDia(c, data, doDia.has(c.id)) ? celula(doDia.get(c.id)) : null,
        ),
        usoHabilidade: consolidado?.usoHabilidade ?? null,
        habilidades: naOrdemDoCatalogo(consolidado?.habilidades ?? []),
      };
    });

    const usadasPorDia = linhas.map((l) => new Set(l.habilidades));
    const inicioContado = maiorData(maiorData(semanaInicio, periodo.inicio), primeiroDia);
    const fimContado = menorData(menorData(semanaFim, periodo.fim), hoje);
    return {
      semanaInicio,
      semanaFim,
      semanaIso: semanaIso(semanaInicio),
      colunas: comportamentos.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo })),
      linhas,
      frequencia: frequencia(
        indice,
        semanaInicio > periodo.inicio ? semanaInicio : periodo.inicio,
        semanaFim < periodo.fim ? semanaFim : periodo.fim,
        hoje,
        primeiroDia,
      ),
      habilidadesMaisUsadas: habilidadesMaisUsadas(indice, inicioContado, fimContado),
      habilidades: MODULOS_HABILIDADES.map((m) => ({
        modulo: m.nome,
        subsecoes: porSubsecao(m.habilidades).map((parte) => ({
          nome: parte.nome,
          habilidades: parte.habilidades.map((h) => ({
            id: h.id,
            nome: nomeHabilidade(h.id),
            usada: usadasPorDia.map((s) => s.has(h.id)),
          })),
        })),
      })),
      fechamento: fechamentos.get(semanaInicio) ?? null,
      anotacoes: dias.flatMap((data) => {
        const texto = dentro(data) ? anotacaoDe(data) : undefined;
        return texto ? [{ data, dia: NOMES_DIAS[diaDaSemana(data)], texto }] : [];
      }),
    };
  });

  const porId = new Map(dados.comportamentos.map((c) => [c.id, c]));
  const linhas: LinhaRegistro[] = [];
  for (const semana of semanas) {
    for (const linha of semana.linhas) {
      if (!linha.preenchido) continue;
      semana.colunas.forEach((coluna, k) => {
        const c = linha.celulas[k];
        if (!c) return;
        linhas.push({
          data: linha.data,
          dia: linha.diaCurto,
          semanaIso: semana.semanaIso,
          item: porId.get(coluna.id)?.nome ?? coluna.nome,
          tipo: coluna.tipo,
          intensidade: c.i,
          seguiu: c.a,
          destaque: c.destaque,
        });
      });
    }
  }

  const diasExportados: LinhaDiaExportada[] = semanas.flatMap((semana) =>
    semana.linhas
      .filter((l) => !l.foraDoPeriodo)
      .map((l): LinhaDiaExportada => {
        const anotacao = anotacaoDe(l.data);
        return {
          data: l.data,
          dia: l.diaCurto,
          semanaIso: semana.semanaIso,
          usoHabilidade: l.usoHabilidade,
          habilidadeIds: l.habilidades,
          habilidades: l.habilidades.map(nomeHabilidade),
          ...(anotacao ? { anotacao } : {}),
        };
      }),
  );

  const ultimo = ultimoDiaPreenchido(indice);
  return {
    nome: dados.perfil?.nome ?? '',
    periodo,
    hoje,
    incluir: opcoes.incluir,
    ultimoRegistro: ultimo && ultimo <= periodo.fim ? ultimo : null,
    semanas,
    linhas,
    dias: diasExportados,
  };
}

/** `cartao-diario_2026-09-22_a_2026-10-18.pdf` */
export function nomeArquivoExportacao(periodo: Periodo, formato: FormatoExportacao): string {
  return `cartao-diario_${periodo.inicio}_a_${periodo.fim}.${formato}`;
}

/** Dias com algum registro ou concluídos no período (para "6 dias registrados"). */
export function contarDiasRegistrados(dados: Dados, periodo: Periodo): number {
  const indice = indexar(dados.dias, dados.registros);
  let n = 0;
  for (let d = periodo.inicio; d <= periodo.fim; d = somarDias(d, 1)) if (diaPreenchido(indice, d)) n++;
  return n;
}

/**
 * Módulo, subseção ("" fora do Caminho do Meio) e nome para exibir. "Outra"
 * leva o grupo ("Outra (Caminho do Meio)"); id desconhecido aparece como está.
 */
export function rotuloHabilidadeComModulo(id: string): { modulo: string; subsecao: string; nome: string } {
  const h = buscarHabilidade(id);
  const modulo = MODULOS_HABILIDADES.find((m) => m.id === h?.moduloId);
  return {
    modulo: modulo?.nome ?? '',
    subsecao: h?.subsecao ? SUBSECOES_HABILIDADES[h.subsecao] : '',
    nome: nomeHabilidade(id),
  };
}
