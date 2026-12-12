import type { Comportamento, DataLocal, Fechamento, Registro } from '@cartao/shared/models';
import { ordenarComportamentos } from './comportamentos';
import {
  NOMES_DIAS,
  diaDaSemana,
  fimDaSemana,
  formatarDiaMes,
  formatarDiaMesLongo,
  formatarPeriodoCurto,
  inicioDaSemana,
  maiorData,
  menorData,
  somarDias,
} from './datas';
import { diaConsolidado, listarSemanas, podeEditarDia, registrosDoDia, type Indice } from './resumos';

/*
 * Histórico (#17): resumo de cada dia e semanas agrupadas, sem tela.
 * Os textos são neutros: nada de "faltou", "perdeu" nem porcentagem (RN11).
 */

/**
 * - `com-registro`: algum registro vivo, habilidade, H ou anotação no dia.
 * - `revisado-vazio`: a pessoa tocou "Concluir" sem marcar nada (tudo conta como 0).
 * - `hoje-vazio`: hoje, ainda sem nada.
 * - `sem-registro`: dia passado sem nada.
 */
export type EstadoDoDiaNoHistorico = 'com-registro' | 'revisado-vazio' | 'hoje-vazio' | 'sem-registro';

export interface ComportamentoNoResumo {
  id: string;
  /** Nome atual (renomeado, arquivado ou oculto depois do registro também). */
  nome: string;
  intensidade: number | null;
  seguiu: boolean | null;
  /** "Me ferir 4 · não agiu", "Usar drogas 2 · agiu", "Me matar 0", "Autovalidação · sem nota", "Me ferir 3". */
  texto: string;
}

export interface ResumoDoDia {
  data: DataLocal;
  ehHoje: boolean;
  estado: EstadoDoDiaNoHistorico;
  /** Maior impulso com nota do dia (o selo); `null` sem nenhuma nota. */
  maiorImpulso: number | null;
  /** No máximo 2, do maior impulso para o menor (empate: ordem dos comportamentos). */
  comportamentos: ComportamentoNoResumo[];
  /** Quantos comportamentos marcados ficaram de fora dos 2. */
  outros: number;
  /** "+1 comportamento" / "+N comportamentos"; vazio com `outros = 0`. */
  textoOutros: string;
  /** Quantas habilidades marcadas (`diaConsolidado`, dias antigos também). */
  habilidades: number;
  /** H do dia; `null` = sem resposta. */
  usoHabilidade: number | null;
  /** Primeira linha não vazia da anotação, inteira (o corte com reticências é do CSS). */
  anotacao: string | null;
  /** Rótulo do link para leitor de tela (seção 9 da UX). */
  rotuloFalado: string;
}

export interface DiaNoHistorico {
  tipo: 'dia';
  resumo: ResumoDoDia;
}

/** 3 ou mais dias seguidos sem registro, fora da janela de edição, numa linha só. */
export interface SequenciaSemRegistro {
  tipo: 'sequencia';
  /** Dia mais antigo da sequência. */
  inicio: DataLocal;
  /** Dia mais recente da sequência. */
  fim: DataLocal;
  dias: number;
  /** "24 a 28 nov · sem registro" */
  texto: string;
}

export type ItemDoHistorico = DiaNoHistorico | SequenciaSemRegistro;

export interface SemanaNoHistorico {
  tipo: 'semana';
  /** Segunda-feira. */
  inicio: DataLocal;
  /** Domingo. */
  fim: DataLocal;
  /** "7–13 dez" ou "7–13 dez · esta semana". */
  periodo: string;
  estaSemana: boolean;
  /** "4 de 5 dias com registro" ou "Nenhum dia com registro". */
  contagem: string;
  fechada: boolean;
  /** Do dia mais recente para o mais antigo, sem futuro nem antes do primeiro dia. */
  itens: ItemDoHistorico[];
}

/** Semanas seguidas sem nenhum dia com registro, fora da janela, num bloco só. */
export interface SemanasVazias {
  tipo: 'semanas-vazias';
  /** Segunda-feira da semana mais antiga do bloco. */
  inicio: DataLocal;
  /** Domingo da semana mais recente do bloco. */
  fim: DataLocal;
  semanas: number;
  /** "3 semanas sem registro" / "1 semana sem registro". */
  titulo: string;
  /** "2 a 22 nov" (a partir do primeiro dia, se ele cair no meio do bloco). */
  periodo: string;
}

export type GrupoDoHistorico = SemanaNoHistorico | SemanasVazias;

export interface Historico {
  /** Da semana mais recente para a mais antiga. */
  grupos: GrupoDoHistorico[];
  comecoDoDiario: DataLocal;
  /** "Começo do seu diário: 31 out 2026." */
  textoComeco: string;
}

export interface EntradaHistorico {
  indice: Indice;
  comportamentos: readonly Comportamento[];
  /** Fechamentos por segunda-feira (já sem lápides, como no store). */
  fechamentos: ReadonlyMap<DataLocal, Fechamento>;
  primeiroDia: DataLocal;
  hoje: DataLocal;
}

/** Mínimo de dias seguidos sem registro (fora da janela) para recolher numa linha. */
export const SEQUENCIA_MINIMA = 3;
/** Grupos por lote na carga por partes. */
export const TAMANHO_LOTE_HISTORICO = 4;

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Comportamentos vigentes por id, com a posição na ordem da tela (para desempate). Guardado por lista. */
const cacheComportamentos = new WeakMap<
  readonly Comportamento[],
  ReadonlyMap<string, { c: Comportamento; ordem: number }>
>();

function porId(comportamentos: readonly Comportamento[]): ReadonlyMap<string, { c: Comportamento; ordem: number }> {
  let mapa = cacheComportamentos.get(comportamentos);
  if (!mapa) {
    mapa = new Map(
      ordenarComportamentos(comportamentos.filter((c) => !c.removidoEm)).map((c, ordem) => [c.id, { c, ordem }]),
    );
    cacheComportamentos.set(comportamentos, mapa);
  }
  return mapa;
}

function textoDoComportamento(nome: string, r: Pick<Registro, 'intensidade' | 'seguiu'>): string {
  if (r.intensidade === null) return `${nome} · sem nota`;
  if (r.intensidade === 0 || r.seguiu === null) return `${nome} ${r.intensidade}`;
  return `${nome} ${r.intensidade} · ${r.seguiu ? 'agiu' : 'não agiu'}`;
}

function faladoDoComportamento(c: ComportamentoNoResumo): string {
  if (c.intensidade === null) return `${c.nome}, sem nota`;
  if (c.intensidade === 0 || c.seguiu === null) return `${c.nome}, impulso ${c.intensidade}`;
  return `${c.nome}, impulso ${c.intensidade}, ${c.seguiu ? 'agiu' : 'não agiu'}`;
}

function primeiraLinha(texto: string | undefined): string | null {
  if (!texto) return null;
  for (const linha of texto.split(/\r?\n/)) {
    const limpa = linha.trim();
    if (limpa) return limpa;
  }
  return null;
}

/** Resumo de um dia para a linha do histórico. */
export function resumoDoDia(
  indice: Indice,
  data: DataLocal,
  comportamentos: readonly Comportamento[],
  hoje: DataLocal,
): ResumoDoDia {
  const mapa = porId(comportamentos);
  // Lápides já saem no índice; registros de comportamento removido também não entram.
  const vivos = registrosDoDia(indice, data)
    .filter((r) => !r.removidoEm)
    .flatMap((r) => {
      const item = mapa.get(r.comportamentoId);
      return item ? [{ r, ...item }] : [];
    })
    .sort((a, b) => (b.r.intensidade ?? -1) - (a.r.intensidade ?? -1) || a.ordem - b.ordem);

  const consolidado = diaConsolidado(indice, data);
  const dia = indice.diasPorData.get(data);
  const anotacao = primeiraLinha(dia?.anotacao);
  const habilidades = consolidado.habilidades.length;
  const usoHabilidade = consolidado.usoHabilidade;
  const ehHoje = data === hoje;

  const notas = vivos.flatMap((v) => (v.r.intensidade === null ? [] : [v.r.intensidade]));
  const maiorImpulso = notas.length ? Math.max(...notas) : null;
  const marcados: ComportamentoNoResumo[] = vivos.map((v) => ({
    id: v.c.id,
    nome: v.c.nome,
    intensidade: v.r.intensidade,
    seguiu: v.r.seguiu,
    texto: textoDoComportamento(v.c.nome, v.r),
  }));
  const mostrados = marcados.slice(0, 2);
  const outros = marcados.length - mostrados.length;

  const temConteudo = marcados.length > 0 || habilidades > 0 || usoHabilidade !== null || anotacao !== null;
  const estado: EstadoDoDiaNoHistorico = temConteudo
    ? 'com-registro'
    : indice.diasConcluidos.has(data)
      ? 'revisado-vazio'
      : ehHoje
        ? 'hoje-vazio'
        : 'sem-registro';

  const nomeDoDia = `${NOMES_DIAS[diaDaSemana(data)]}, ${formatarDiaMesLongo(data)}${ehHoje ? ', hoje' : ''}`;
  let detalhe: string;
  if (estado === 'com-registro') {
    const partes = mostrados.map(faladoDoComportamento);
    if (outros) partes.push(`mais ${plural(outros, 'comportamento', 'comportamentos')}`);
    if (habilidades) partes.push(plural(habilidades, 'habilidade', 'habilidades'));
    if (usoHabilidade !== null) partes.push(`uso de habilidades ${usoHabilidade}`);
    if (anotacao) partes.push(`anotação: ${anotacao}`);
    detalhe = partes.join('; ');
  } else if (estado === 'revisado-vazio') {
    detalhe = 'nada marcado, tudo conta como 0';
  } else if (estado === 'hoje-vazio') {
    detalhe = 'ainda não preenchido';
  } else {
    detalhe = 'sem registro';
  }

  return {
    data,
    ehHoje,
    estado,
    maiorImpulso,
    comportamentos: mostrados,
    outros,
    textoOutros: outros ? `+${plural(outros, 'comportamento', 'comportamentos')}` : '',
    habilidades,
    usoHabilidade,
    anotacao,
    rotuloFalado: `${nomeDoDia}: ${detalhe}`,
  };
}

/** "7–13 dez", "30 nov–6 dez". */
export function rotuloDaSemana(inicio: DataLocal, fim: DataLocal): string {
  if (inicio.slice(0, 7) === fim.slice(0, 7)) return `${Number(inicio.slice(8))}–${formatarDiaMes(fim)}`;
  return `${formatarDiaMes(inicio)}–${formatarDiaMes(fim)}`;
}

/** "31 out 2026" */
function dataComAno(data: DataLocal): string {
  return `${formatarDiaMes(data)} ${data.slice(0, 4)}`;
}

/** Junta 3+ dias seguidos sem registro e fora da janela numa linha; o resto fica dia a dia. */
function itensDaSemana(resumos: readonly ResumoDoDia[], hoje: DataLocal): ItemDoHistorico[] {
  const itens: ItemDoHistorico[] = [];
  let corrida: ResumoDoDia[] = [];
  const fecharCorrida = () => {
    if (corrida.length >= SEQUENCIA_MINIMA) {
      const fim = corrida[0].data;
      const inicio = corrida[corrida.length - 1].data;
      itens.push({
        tipo: 'sequencia',
        inicio,
        fim,
        dias: corrida.length,
        texto: `${formatarPeriodoCurto(inicio, fim)} · sem registro`,
      });
    } else {
      itens.push(...corrida.map((resumo): DiaNoHistorico => ({ tipo: 'dia', resumo })));
    }
    corrida = [];
  };
  for (const resumo of resumos) {
    if (resumo.estado === 'sem-registro' && !podeEditarDia(resumo.data, hoje)) {
      corrida.push(resumo);
    } else {
      fecharCorrida();
      itens.push({ tipo: 'dia', resumo });
    }
  }
  fecharCorrida();
  return itens;
}

/**
 * Semanas do histórico (seg–dom), da mais recente para a mais antiga, sem dias
 * futuros nem anteriores ao primeiro dia. Semanas seguidas sem nenhum dia com
 * registro, todas fora da janela, viram um bloco `semanas-vazias`.
 */
/**
 * "N de M dias com registro" pelo mesmo critério da linha de cada dia: conta o
 * que o resumo mostra como registrado ou revisado. Assim um dia que só tem
 * registros de um comportamento removido não aparece como "sem registro" na
 * linha e como registrado no cabeçalho. Como em `frequencia`, hoje só entra no
 * total quando já tem registro.
 */
function contarSemana(resumos: readonly ResumoDoDia[], hoje: DataLocal): { preenchidos: number; total: number } {
  let preenchidos = 0;
  let total = 0;
  for (const r of resumos) {
    const registrado = r.estado === 'com-registro' || r.estado === 'revisado-vazio';
    if (registrado) preenchidos++;
    if (registrado || r.data < hoje) total++;
  }
  return { preenchidos, total };
}

export function montarHistorico(entrada: EntradaHistorico): Historico {
  const { indice, comportamentos, fechamentos, primeiroDia, hoje } = entrada;
  const grupos: GrupoDoHistorico[] = [];
  let vazias: SemanasVazias | null = null;
  const fecharVazias = () => {
    if (!vazias) return;
    vazias.titulo = `${plural(vazias.semanas, 'semana', 'semanas')} sem registro`;
    vazias.periodo = formatarPeriodoCurto(maiorData(vazias.inicio, primeiroDia), vazias.fim);
    grupos.push(vazias);
    vazias = null;
  };

  const semanaAtual = inicioDaSemana(hoje);
  for (const inicio of listarSemanas(primeiroDia, hoje)) {
    const fim = fimDaSemana(inicio);
    const ultimo = menorData(fim, hoje);
    const primeiro = maiorData(inicio, primeiroDia);
    const resumos: ResumoDoDia[] = [];
    for (let d = ultimo; d >= primeiro; d = somarDias(d, -1)) {
      resumos.push(resumoDoDia(indice, d, comportamentos, hoje));
    }
    const freq = contarSemana(resumos, hoje);
    const nenhum = freq.preenchidos === 0 && resumos.every((r) => r.estado === 'sem-registro');
    const foraDaJanela = !podeEditarDia(ultimo, hoje);

    if (nenhum && foraDaJanela) {
      // Da mais recente para a mais antiga: o bloco cresce para trás.
      if (vazias) {
        vazias.inicio = inicio;
        vazias.semanas++;
      } else {
        vazias = { tipo: 'semanas-vazias', inicio, fim, semanas: 1, titulo: '', periodo: '' };
      }
      continue;
    }
    fecharVazias();

    const estaSemana = inicio === semanaAtual;
    const periodo = rotuloDaSemana(inicio, fim);
    const f = fechamentos.get(inicio);
    grupos.push({
      tipo: 'semana',
      inicio,
      fim,
      periodo: estaSemana ? `${periodo} · esta semana` : periodo,
      estaSemana,
      contagem: freq.preenchidos
        ? `${freq.preenchidos} de ${freq.total} ${freq.total === 1 ? 'dia' : 'dias'} com registro`
        : 'Nenhum dia com registro',
      fechada: !!f && !f.removidoEm && !!f.fechadaEm,
      itens: itensDaSemana(resumos, hoje),
    });
  }
  fecharVazias();

  return {
    grupos,
    comecoDoDiario: primeiroDia,
    textoComeco: `Começo do seu diário: ${dataComAno(primeiroDia)}.`,
  };
}

export interface FatiaDoHistorico {
  visiveis: GrupoDoHistorico[];
  haMais: boolean;
  /** Semanas de calendário no último lote, para "Mais N semanas carregadas". */
  semanasNoUltimoLote: number;
}

/** Carga por partes: cada grupo (semana ou bloco de semanas vazias) conta como uma unidade do lote. */
export function fatiarHistorico(
  grupos: readonly GrupoDoHistorico[],
  lotes: number,
  tamanhoLote = TAMANHO_LOTE_HISTORICO,
): FatiaDoHistorico {
  const n = Math.max(1, Math.floor(lotes));
  const visiveis = grupos.slice(0, n * tamanhoLote);
  const ultimoLote = visiveis.slice((n - 1) * tamanhoLote);
  return {
    visiveis,
    haMais: grupos.length > visiveis.length,
    semanasNoUltimoLote: ultimoLote.reduce((total, g) => total + (g.tipo === 'semana' ? 1 : g.semanas), 0),
  };
}
