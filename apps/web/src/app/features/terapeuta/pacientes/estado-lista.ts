import { Injectable, effect, inject, signal } from '@angular/core';
import type { AbaPacientes } from '@cartao/shared/domain';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';

/**
 * Aba e busca da lista, para voltar a ela como estava. A busca fica só na
 * memória (na URL, seria nome de paciente no histórico) e some ao bloquear.
 */
@Injectable({ providedIn: 'root' })
export class EstadoListaPacientes {
  readonly aba = signal<AbaPacientes>('ativos');
  readonly busca = signal('');

  constructor() {
    const sessao = inject(SessaoTerapeuta);
    effect(() => {
      if (sessao.estado() === 'desbloqueado') return;
      this.aba.set('ativos');
      this.busca.set('');
    });
  }
}
