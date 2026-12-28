import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { paraDataLocal } from '@cartao/shared/domain';
import type { DataLocal } from '@cartao/shared/models';

/** "Hoje" como sinal: vira sozinho à meia-noite e quando o app volta do segundo plano. */
@Injectable({ providedIn: 'root' })
export class Relogio {
  private readonly _hoje = signal(paraDataLocal(new Date()));
  readonly hoje = this._hoje.asReadonly();

  constructor() {
    const documento = inject(DOCUMENT);
    const atualizar = () => void this.atualizar();
    const intervalo = setInterval(atualizar, 30_000);
    documento.addEventListener('visibilitychange', atualizar);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(intervalo);
      documento.removeEventListener('visibilitychange', atualizar);
    });
  }

  /**
   * Lê o dia agora, sem esperar a próxima verificação (a cada 30 s), e o
   * devolve. Para ações que dependem do dia no momento do toque.
   */
  atualizar(): DataLocal {
    const hoje = paraDataLocal(this.agora());
    this._hoje.set(hoje);
    return hoje;
  }

  agora(): Date {
    return new Date();
  }

  instante(): string {
    return this.agora().toISOString();
  }
}
