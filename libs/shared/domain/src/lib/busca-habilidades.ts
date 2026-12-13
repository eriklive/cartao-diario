import { MODULOS_HABILIDADES, type Habilidade } from '@cartao/shared/models';

/** Por que a habilidade apareceu na busca: o nome principal, um apelido ou o nome em inglês. */
export type MotivoBusca = 'nome' | 'apelido' | 'original';

export interface ResultadoBusca {
  habilidade: Habilidade;
  motivo: MotivoBusca;
  /** O apelido ou o nome em inglês que bateu (ausente quando bateu o nome principal). */
  termo?: string;
}

/**
 * Texto para comparar: sem acento, em minúsculas, com pontuação virando espaço
 * ("Distraindo-se" ≈ "distraindo se") e espaços colapsados.
 */
export function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const OUTRA = 'outra';

const contemTodas = (campo: string, palavras: readonly string[]) => {
  const alvo = normalizarBusca(campo);
  return palavras.every((p) => alvo.includes(p));
};

/**
 * Busca no catálogo pelo nome principal, pelos apelidos e pelo nome em inglês
 * (RN4 e regras 4.3 da UX da #15). Todas as palavras do texto precisam aparecer,
 * em qualquer parte, no mesmo campo. Resultado na ordem do catálogo. "Outra" só
 * entra quando o texto bate com "outra" (ex.: "out", "outra"), nunca por uma
 * letra solta. Texto vazio → lista vazia.
 */
export function buscarHabilidades(texto: string): ResultadoBusca[] {
  const normal = normalizarBusca(texto);
  if (!normal) return [];
  const palavras = normal.split(' ');
  const bateOutra = palavras.every((p) => OUTRA.includes(p)) && palavras.some((p) => p.length >= 3);

  const resultados: ResultadoBusca[] = [];
  for (const m of MODULOS_HABILIDADES) {
    for (const h of m.habilidades) {
      if (h.id.endsWith('.outra')) {
        if (bateOutra) resultados.push({ habilidade: h, motivo: 'nome' });
        continue;
      }
      if (contemTodas(h.nome, palavras)) {
        resultados.push({ habilidade: h, motivo: 'nome' });
        continue;
      }
      const apelido = h.apelidos.find((a) => contemTodas(a, palavras));
      // Apelido igual ao nome em inglês ("Cope ahead") aparece como "Em inglês".
      if (apelido && h.original && normalizarBusca(apelido) === normalizarBusca(h.original)) {
        resultados.push({ habilidade: h, motivo: 'original', termo: h.original });
        continue;
      }
      if (apelido) {
        resultados.push({ habilidade: h, motivo: 'apelido', termo: apelido });
        continue;
      }
      if (h.original && contemTodas(h.original, palavras)) {
        resultados.push({ habilidade: h, motivo: 'original', termo: h.original });
      }
    }
  }
  return resultados;
}
