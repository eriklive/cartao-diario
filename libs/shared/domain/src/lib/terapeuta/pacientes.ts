import { RECENTES_MAX, telefoneValido, type DataLocal, type Paciente } from '@cartao/shared/models';
import { normalizarBusca } from '../busca-habilidades';

export type AbaPacientes = 'ativos' | 'encerrados';

type Listado = Pick<Paciente, 'id' | 'nome' | 'encerradoEm' | 'removidoEm'>;

const ordemAlfabetica = (a: Listado, b: Listado) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });

const naAba = (p: Listado, aba: AbaPacientes) => !p.removidoEm && !!p.encerradoEm === (aba === 'encerrados');

/** Os pacientes da aba, de A a Z, filtrados pela busca (sem diferenciar acento e caixa). */
export function filtrarPacientes<T extends Listado>(lista: readonly T[], aba: AbaPacientes, busca = ''): T[] {
  const termo = normalizarBusca(busca);
  return lista
    .filter((p) => naAba(p, aba) && (!termo || normalizarBusca(p.nome).includes(termo)))
    .sort(ordemAlfabetica);
}

export function contarPorAba(lista: readonly Listado[]): Record<AbaPacientes, number> {
  return {
    ativos: lista.filter((p) => naAba(p, 'ativos')).length,
    encerrados: lista.filter((p) => naAba(p, 'encerrados')).length,
  };
}

export const validarTelefone = telefoneValido;

/** `tel:` só com os dígitos e o "+". */
export function linkTelefone(telefone: string): string {
  return `tel:${telefone.replace(/[^\d+]/g, '')}`;
}

/** Compara nomes sem caixa, acento e espaços sobrando (mantém pontuação e símbolos). */
function chaveDoNome(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/\s+/g, ' ')
    .trim();
}

export function nomeDuplicado(lista: readonly Listado[], nome: string, ignorarId?: string): boolean {
  const chave = chaveDoNome(nome);
  return !!chave && lista.some((p) => !p.removidoEm && p.id !== ignorarId && chaveDoNome(p.nome) === chave);
}

/** Confirmação de "Apagar de vez": o nome digitado é o da ficha. */
export function nomeConfere(digitado: string, nome: string): boolean {
  return chaveDoNome(digitado) === chaveDoNome(nome);
}

/** Primeira letra do primeiro e do último nome; num nome só, as duas primeiras. */
export function iniciais(nome: string): string {
  const palavras = nome.trim().split(/\s+/).filter(Boolean);
  if (!palavras.length) return '';
  const letras =
    palavras.length === 1 ? [...palavras[0]].slice(0, 2) : [[...palavras[0]][0], [...palavras[palavras.length - 1]][0]];
  return letras.join('').toLocaleUpperCase('pt-BR');
}

/** A data de início do acompanhamento não pode ser futura. */
export function validarInicio(data: DataLocal, hoje: DataLocal): boolean {
  return data <= hoje;
}

/** Abertos recentemente: sem repetir, o mais recente primeiro, no máximo 3. */
export function atualizarRecentes(recentes: readonly string[], id: string): string[] {
  return [id, ...recentes.filter((r) => r !== id)].slice(0, RECENTES_MAX);
}
