import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  AVISO_GERAL_GUIA,
  FONTE_GUIA,
  FRASES_MODULOS,
  MODULOS_HABILIDADES,
  SUBSECOES_HABILIDADES,
  explicacaoHabilidade,
  type Habilidade,
} from '@cartao/shared/models';
import { Cabecalho } from '../../ui/cabecalho';
import { ExplicacaoHabilidadeBloco } from '../../ui/explicacao-habilidade';
import { Icone } from '../../ui/icone';

export interface SecaoGuia {
  id: string;
  nome: string;
  frase: string | undefined;
  habilidades: readonly Habilidade[];
}

export interface ModuloGuia extends SecaoGuia {
  /** Subseções dentro do módulo (Caminho do Meio, em Efetividade Interpessoal). */
  subsecoes: readonly SecaoGuia[];
}

/**
 * Módulos do guia, na ordem do catálogo: só habilidades com explicação ("Outra"
 * e ids sem texto ficam de fora) e só módulos com ao menos uma delas.
 */
export function montarGuia(): ModuloGuia[] {
  const guia: ModuloGuia[] = [];
  for (const m of MODULOS_HABILIDADES) {
    const comTexto = m.habilidades.filter((h) => !!explicacaoHabilidade(h.id));
    const subsecoes: SecaoGuia[] = [];
    for (const [id, nome] of Object.entries(SUBSECOES_HABILIDADES)) {
      const habilidades = comTexto.filter((h) => h.subsecao === id);
      if (habilidades.length) subsecoes.push({ id, nome, frase: FRASES_MODULOS[id], habilidades });
    }
    const proprias = comTexto.filter((h) => !h.subsecao);
    if (!proprias.length && !subsecoes.length) continue;
    guia.push({ id: m.id, nome: m.nome, frase: FRASES_MODULOS[m.id], habilidades: proprias, subsecoes });
  }
  return guia;
}

/** `id` seguro para atributos (`tolerancia.tip` → `tolerancia-tip`). */
const idSeguro = (id: string) => id.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');

/**
 * Guia de habilidades (`/habilidades`): todas as habilidades por módulo, em
 * sanfonas. Só usa o catálogo e os textos: nada lido do store nem gravado.
 * As sanfonas começam fechadas a cada visita (estado só nesta página).
 */
@Component({
  selector: 'cd-habilidades',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, Cabecalho, ExplicacaoHabilidadeBloco, Icone],
  templateUrl: './habilidades.html',
  styleUrl: './habilidades.scss',
})
export class HabilidadesPagina {
  protected readonly guia = montarGuia();
  protected readonly aviso = AVISO_GERAL_GUIA;
  protected readonly fonte = FONTE_GUIA;
  protected readonly idSeguro = idSeguro;

  /** Ids das sanfonas abertas (várias ao mesmo tempo). */
  protected readonly abertas = signal<ReadonlySet<string>>(new Set());

  protected alternar(id: string): void {
    this.abertas.update((atual) => {
      const nova = new Set(atual);
      if (!nova.delete(id)) nova.add(id);
      return nova;
    });
  }
}
