import { MODULOS_HABILIDADES, type Habilidade } from '@cartao/shared/models';

export interface NomeNovo {
  /** Nome(s) antigo(s): "DEAR + MAN", "Verificação dos fatos". */
  de: string;
  /** Nome atual no catálogo. */
  para: string;
  /** Sigla lida em inglês (`lang="en"`). */
  idioma?: 'en';
  /** Nome antigo lido em inglês: só quando o nome novo é sigla em inglês e os antigos também são siglas ("DEAR + MAN"). */
  idiomaDe?: 'en';
}

export interface MudancasHabilidades {
  nomesNovos: NomeNovo[];
  novas: Habilidade[];
}

/**
 * Listas da folha "O que mudou nas habilidades" (UX 4.10 da #15), montadas do
 * catálogo: "Nomes novos" a partir de `nomesAntigos` e "Novas" a partir de
 * `nova`, na ordem do catálogo. Se um nome mudar no catálogo, a folha acompanha.
 */
export function mudancasHabilidades(modulos: typeof MODULOS_HABILIDADES = MODULOS_HABILIDADES): MudancasHabilidades {
  const habilidades = modulos.flatMap((m) => m.habilidades);
  return {
    nomesNovos: habilidades
      .filter((h) => h.nomesAntigos?.length)
      .map((h) => {
        const antigos = h.nomesAntigos ?? [];
        const siglas = h.idioma === 'en' && antigos.every((n) => n === n.toLocaleUpperCase('pt-BR'));
        return { de: antigos.join(' + '), para: h.nome, idioma: h.idioma, ...(siglas && { idiomaDe: 'en' as const }) };
      }),
    novas: habilidades.filter((h) => h.nova),
  };
}
