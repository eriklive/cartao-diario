import { Injectable, effect, inject, untracked } from '@angular/core';
import { SessaoTerapeuta } from '../../core/terapeuta/sessao-terapeuta';
import { Avisos, type AcaoDoAviso } from '../../ui/avisos';

/** Avisos com nome de paciente: somem quando o modo bloqueia, para não ficarem sobre a tela do PIN. */
@Injectable({ providedIn: 'root' })
export class AvisosDePaciente {
  private readonly avisos = inject(Avisos);
  private abertos: number[] = [];

  constructor() {
    const sessao = inject(SessaoTerapeuta);
    effect(() => {
      if (sessao.estado() === 'desbloqueado') return;
      untracked(() => {
        for (const id of this.abertos) this.avisos.fechar(id);
        this.abertos = [];
      });
    });
  }

  info(texto: string, acao?: AcaoDoAviso): void {
    this.abertos.push(this.avisos.info(texto, acao));
  }
}
