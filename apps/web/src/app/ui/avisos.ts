import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injectable, computed, inject, signal } from '@angular/core';
import { Icone } from './icone';

export interface AcaoDoAviso {
  rotulo: string;
  executar: () => void;
  /** Tocar na ação fecha o aviso (padrão). */
  fechar?: boolean;
}

export interface Aviso {
  id: number;
  texto: string;
  tipo: 'info' | 'erro';
  acoes: AcaoDoAviso[];
  /** Erro que não some sozinho (`role="alert"`), fora do limite de avisos na pilha. */
  fixo?: boolean;
}

/** Mensagens curtas (toasts), lidas por leitores de tela. */
@Injectable({ providedIn: 'root' })
export class Avisos {
  private seq = 0;
  readonly lista = signal<Aviso[]>([]);

  /**
   * Devolve o id, para fechar o aviso antes do tempo. Sem duração, some em 5 s;
   * com ação, fica até ser tocado ou fechado (a não ser que venha uma duração).
   */
  info(texto: string, acao?: AcaoDoAviso, duracaoMs?: number): number {
    return this.mostrar({ texto, tipo: 'info', acoes: acao ? [acao] : [] }, duracaoMs ?? (acao ? 0 : 5000));
  }

  erro(texto: string): number {
    return this.mostrar({ texto, tipo: 'erro', acoes: [] }, 8000);
  }

  /** Erro que fica até ser resolvido ou fechado: lido na hora (`role="alert"`). */
  alerta(texto: string, acoes: AcaoDoAviso[] = []): number {
    return this.mostrar({ texto, tipo: 'erro', acoes, fixo: true }, 0);
  }

  /** Mostra a mensagem de um erro de validação, ou uma genérica para falhas inesperadas. */
  falha(erro: unknown, generico = 'Não foi possível salvar. Tente de novo.'): void {
    const deValidacao = erro instanceof Error && erro.name === 'ErroDeValidacao';
    if (!deValidacao) console.error(erro);
    this.erro(deValidacao ? erro.message : generico);
  }

  /** O aviso ainda está na tela. */
  aberto(id: number): boolean {
    return this.lista().some((a) => a.id === id);
  }

  /** Troca as ações de um aviso aberto, sem recriá-lo (o leitor não relê e o foco não se perde). */
  trocarAcoes(id: number, acoes: AcaoDoAviso[]): void {
    this.lista.update((l) => l.map((a) => (a.id === id ? { ...a, acoes } : a)));
  }

  fechar(id: number): void {
    this.lista.update((l) => l.filter((a) => a.id !== id));
  }

  private mostrar(aviso: Omit<Aviso, 'id'>, duracaoMs: number): number {
    const id = ++this.seq;
    this.lista.update((l) => {
      const fixos = l.filter((a) => a.fixo);
      const outros = l.filter((a) => !a.fixo);
      return [...fixos, ...outros.slice(aviso.fixo ? -3 : -2), { ...aviso, id }];
    });
    if (duracaoMs > 0) setTimeout(() => this.fechar(id), duracaoMs);
    return id;
  }
}

@Component({
  selector: 'cd-avisos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone, NgTemplateOutlet],
  styles: `
    :host {
      position: fixed;
      left: 0;
      right: 0;
      /* Sobe a altura do rodapé fixo quando a tela tem um (--cd-folga-avisos, em styles.scss). */
      bottom: calc(var(--cd-folga-avisos, 0px) + var(--cd-seguro-baixo) + 12px);
      z-index: 50;
      pointer-events: none;
    }
    .pilha {
      max-width: var(--cd-largura-max);
      margin: 0 auto;
      padding: 0 var(--cd-margem);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .grupo {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .grupo:empty {
      display: none;
    }
    .aviso {
      pointer-events: auto;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 8px 8px 16px;
      min-height: 52px;
      border-radius: var(--cd-raio-m);
      background: var(--cd-texto);
      color: #ffffff;
      font-size: 15px;
      line-height: 1.35;
    }
    .aviso--erro {
      background: var(--cd-perigo);
    }
    .aviso--fixo {
      flex-wrap: wrap;
    }
    .texto {
      flex: 1;
    }
    .aviso--fixo .texto {
      flex-basis: calc(100% - 52px);
    }
    .acoes {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .aviso--fixo .acoes {
      order: 3;
      flex-basis: 100%;
      padding-bottom: 4px;
    }
    .acao {
      min-height: 44px;
      padding: 0 12px;
      border: 0;
      border-radius: 10px;
      background: #ffffff;
      color: var(--cd-texto);
      font-weight: 700;
    }
    .fechar {
      color: #ffffff;
    }
  `,
  template: `
    <div class="pilha">
      <div class="grupo" role="alert">
        @for (aviso of fixos(); track aviso.id) {
          <ng-container *ngTemplateOutlet="item; context: { $implicit: aviso }" />
        }
      </div>
      <div class="grupo" role="status" aria-live="polite">
        @for (aviso of passageiros(); track aviso.id) {
          <ng-container *ngTemplateOutlet="item; context: { $implicit: aviso }" />
        }
      </div>
    </div>
    <ng-template #item let-aviso>
      <div class="aviso" [class.aviso--erro]="aviso.tipo === 'erro'" [class.aviso--fixo]="aviso.fixo">
        <span class="texto">{{ aviso.texto }}</span>
        @if (aviso.acoes.length) {
          <div class="acoes">
            @for (acao of aviso.acoes; track acao.rotulo) {
              <button type="button" class="acao" (click)="tocar(aviso, acao)">{{ acao.rotulo }}</button>
            }
          </div>
        }
        <button type="button" class="cd-botao-icone fechar" aria-label="Fechar aviso" (click)="avisos.fechar(aviso.id)">
          <cd-icone nome="fechar" [tamanho]="18" />
        </button>
      </div>
    </ng-template>
  `,
})
export class AvisosRegiao {
  protected readonly avisos = inject(Avisos);
  protected readonly fixos = computed(() => this.avisos.lista().filter((a) => a.fixo));
  protected readonly passageiros = computed(() => this.avisos.lista().filter((a) => !a.fixo));

  protected tocar(aviso: Aviso, acao: AcaoDoAviso): void {
    acao.executar();
    if (acao.fechar ?? true) this.avisos.fechar(aviso.id);
  }
}
