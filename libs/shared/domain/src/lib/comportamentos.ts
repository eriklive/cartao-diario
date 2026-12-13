import {
  LIMITE_ALVOS,
  NomeComportamentoSchema,
  type Comportamento,
  type DataLocal,
  type Registro,
  type TipoComportamento,
} from '@cartao/shared/models';

/** Impulsos primeiro, depois alvos; dentro de cada grupo, pela ordem. */
export function ordenarComportamentos<T extends Pick<Comportamento, 'tipo' | 'ordem'>>(lista: readonly T[]): T[] {
  return [...lista].sort((a, b) => (a.tipo === b.tipo ? a.ordem - b.ordem : a.tipo === 'impulso' ? -1 : 1));
}

export function vigentes(lista: readonly Comportamento[]): Comportamento[] {
  return lista.filter((c) => !c.removidoEm);
}

export function alvosAtivos(lista: readonly Comportamento[]): Comportamento[] {
  return ordenarComportamentos(lista.filter((c) => c.tipo === 'alvo' && !c.removidoEm && !c.arquivadoEm));
}

export function alvosArquivados(lista: readonly Comportamento[]): Comportamento[] {
  return ordenarComportamentos(lista.filter((c) => c.tipo === 'alvo' && !c.removidoEm && !!c.arquivadoEm));
}

export function impulsos(lista: readonly Comportamento[]): Comportamento[] {
  return ordenarComportamentos(lista.filter((c) => c.tipo === 'impulso' && !c.removidoEm));
}

/** Só "Usar drogas" pode ser ocultado do registro; Me matar e Me ferir nunca (RN15–RN16 da #15). */
export function podeOcultar(c: Pick<Comportamento, 'chave'>): boolean {
  return c.chave === 'usar-drogas';
}

/** Oculto do registro do dia (e só vale para quem pode ser ocultado). */
export function estaOculto(c: Pick<Comportamento, 'chave' | 'ocultoEm'>): boolean {
  return !!c.ocultoEm && podeOcultar(c);
}

/** Impulsos que aparecem no registro do dia (sem o oculto). */
export function impulsosVisiveis(lista: readonly Comportamento[]): Comportamento[] {
  return impulsos(lista).filter((c) => !estaOculto(c));
}

/** Resumo de Ajustes › Meus comportamentos: "{n} impulsos · {m} comportamentos-alvo", com " · 1 oculto". */
export function resumoComportamentos(lista: readonly Comportamento[]): string {
  const n = impulsosVisiveis(lista).length;
  const m = alvosAtivos(lista).length;
  const ocultos = impulsos(lista).length - n;
  const base = `${n} ${n === 1 ? 'impulso' : 'impulsos'} · ${m} ${m === 1 ? 'comportamento-alvo' : 'comportamentos-alvo'}`;
  return ocultos ? `${base} · ${ocultos} ${ocultos === 1 ? 'oculto' : 'ocultos'}` : base;
}

export function podeAdicionarAlvo(lista: readonly Comportamento[]): boolean {
  return alvosAtivos(lista).length < LIMITE_ALVOS;
}

/**
 * O que aparece na lista de um dia: ativos desde aquela data. Arquivados e
 * "Usar drogas" oculto somem, a não ser que já tenham resposta naquele dia.
 */
export function visiveisNoDia(
  lista: readonly Comportamento[],
  data: DataLocal,
  idsComRegistro: ReadonlySet<string> = new Set(),
): Comportamento[] {
  return ordenarComportamentos(
    lista.filter(
      (c) => !c.removidoEm && (idsComRegistro.has(c.id) || (c.ativoDesde <= data && !c.arquivadoEm && !estaOculto(c))),
    ),
  );
}

/**
 * Colunas de uma exportação: o que estava ativo no período ou tem resposta nele.
 * "Usar drogas" oculto só entra se tiver resposta no período (RN18).
 */
export function comportamentosDoPeriodo(
  lista: readonly Comportamento[],
  registros: readonly Registro[],
  inicio: DataLocal,
  fim: DataLocal,
): Comportamento[] {
  const comResposta = new Set(
    registros.filter((r) => !r.removidoEm && r.data >= inicio && r.data <= fim).map((r) => r.comportamentoId),
  );
  return ordenarComportamentos(
    lista.filter(
      (c) =>
        !c.removidoEm &&
        (comResposta.has(c.id) ||
          (c.ativoDesde <= fim && (!c.arquivadoEm || c.arquivadoEm >= inicio) && !estaOculto(c))),
    ),
  );
}

export function proximaOrdem(lista: readonly Comportamento[], tipo: TipoComportamento): number {
  return lista.filter((c) => c.tipo === tipo).reduce((max, c) => Math.max(max, c.ordem + 1), 0);
}

/** Mensagem de erro para um nome de alvo, ou `null` se estiver ok. */
export function validarNomeComportamento(
  nome: string,
  lista: readonly Comportamento[],
  ignorarId?: string,
): string | null {
  const resultado = NomeComportamentoSchema.safeParse(nome);
  if (!resultado.success) return resultado.error.issues[0]?.message ?? 'Nome inválido';
  const normalizado = resultado.data.toLocaleLowerCase('pt-BR');
  const repetido = lista.some(
    (c) => !c.removidoEm && c.id !== ignorarId && c.nome.toLocaleLowerCase('pt-BR') === normalizado,
  );
  return repetido ? 'Já existe um comportamento com esse nome' : null;
}
