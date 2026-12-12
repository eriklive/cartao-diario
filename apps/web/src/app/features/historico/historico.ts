import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NOMES_DIAS_CURTOS, diaDaSemana, montarHistorico, type ResumoDoDia } from '@cartao/shared/domain';
import { CartaoStore } from '../../core/dados/cartao-store';
import { ApoioCvv } from '../../ui/apoio';
import { Cabecalho } from '../../ui/cabecalho';
import { Icone } from '../../ui/icone';
import { SeloIntensidade } from '../../ui/intensidade';

/** "3 habilidades · H 5", "1 habilidade", "H 2"; vazio sem nenhum dos dois. */
export function textoHabilidades(r: Pick<ResumoDoDia, 'habilidades' | 'usoHabilidade'>): string {
  const partes: string[] = [];
  if (r.habilidades) partes.push(`${r.habilidades} ${r.habilidades === 1 ? 'habilidade' : 'habilidades'}`);
  if (r.usoHabilidade !== null) partes.push(`H ${r.usoHabilidade}`);
  return partes.join(' · ');
}

/**
 * Histórico (#17): as páginas do diário agrupadas por semana, da mais recente
 * para a mais antiga. Só lê do store; nenhuma ação de escrita.
 */
@Component({
  selector: 'cd-historico',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ApoioCvv, Cabecalho, Icone, SeloIntensidade],
  templateUrl: './historico.html',
  styleUrl: './historico.scss',
})
export class HistoricoPagina {
  private readonly store = inject(CartaoStore);

  protected readonly hoje = this.store.hoje;
  protected readonly historico = computed(() =>
    montarHistorico({
      indice: this.store.indice(),
      comportamentos: this.store.comportamentos(),
      fechamentos: this.store.fechamentos(),
      primeiroDia: this.store.primeiroDia(),
      hoje: this.store.hoje(),
    }),
  );
  protected readonly grupos = computed(() => this.historico().grupos);

  /** Só hoje, ainda sem nada: o diário começa hoje. */
  protected readonly inicial = computed(() => {
    const grupos = this.grupos();
    if (grupos.length !== 1 || grupos[0].tipo !== 'semana') return false;
    const itens = grupos[0].itens;
    return itens.length === 1 && itens[0].tipo === 'dia' && itens[0].resumo.estado === 'hoje-vazio';
  });

  protected readonly diaCurto = (data: string) => NOMES_DIAS_CURTOS[diaDaSemana(data)];
  protected readonly numeroDoDia = (data: string) => Number(data.slice(8));
  protected readonly textoHabilidades = textoHabilidades;
}
