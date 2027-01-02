import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { Cabecalho } from '../../../ui/cabecalho';
import { DESTINOS_TERAPEUTA } from '../../../ui/menu-principal';

@Component({
  selector: 'cd-inicio-terapeuta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Cabecalho],
  template: `
    <main class="cd-tela">
      <cd-cabecalho [titulo]="titulo()" selo="Modo terapeuta" [menu]="true" [destinosMenu]="destinos" />
    </main>
  `,
})
export class InicioTerapeutaPagina {
  private readonly store = inject(TerapeutaStore);

  /** Só o que já tem tela: "Ajustes" entra no menu com os Ajustes do modo (#69). */
  protected readonly destinos = DESTINOS_TERAPEUTA.filter((d) => d.rota === '/terapeuta');
  protected readonly titulo = computed(() => {
    const nome = this.store.perfil()?.nome;
    return nome ? `Olá, ${nome}` : 'Olá';
  });
}
