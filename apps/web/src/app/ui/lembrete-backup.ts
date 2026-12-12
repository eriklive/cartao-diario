import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import type { DataLocal } from '@cartao/shared/models';
import { CartaoStore } from '../core/dados/cartao-store';
import { Backups } from '../core/plataforma/backups';
import { diasDesde, tempoDesde } from '../core/tempo';
import { Avisos } from './avisos';
import { Icone } from './icone';

/** Depois de quantos dias sem backup o lembrete aparece. */
export const DIAS_PARA_LEMBRAR_BACKUP = 14;

/**
 * Começo do texto do lembrete quando o backup está pendente ("Você ainda não
 * fez nenhum backup." / "Último backup há 15 dias."), ou `null` em dia. Sem
 * nenhum registro não há o que guardar, e o lembrete não aparece.
 */
export function backupPendente(
  temRegistros: boolean,
  ultimoBackupEm: string | undefined,
  hoje: DataLocal,
): string | null {
  if (!temRegistros) return null;
  if (ultimoBackupEm && diasDesde(ultimoBackupEm, hoje) < DIAS_PARA_LEMBRAR_BACKUP) return null;
  return ultimoBackupEm ? `Último backup ${tempoDesde(ultimoBackupEm, hoje)}.` : 'Você ainda não fez nenhum backup.';
}

/**
 * Cartão "Faça um backup", só quando o backup está pendente (14 dias). Em Hoje
 * e no fim do Histórico (#17): o mesmo cartão, o mesmo texto e a mesma ação.
 */
@Component({
  selector: 'cd-lembrete-backup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone],
  // Sem caixa própria: em dia, não ocupa espaço (nem o espaçamento entre os cartões da tela).
  styles: `
    :host {
      display: contents;
    }
  `,
  template: `
    @if (mensagem(); as mensagem) {
      <section class="cd-cartao" aria-labelledby="titulo-backup">
        <h2 id="titulo-backup" class="cd-lista__titulo">Faça um backup</h2>
        <p class="cd-ajuda">
          {{ mensagem }} Seus registros ficam só neste celular: se ele for trocado ou perdido, o backup é o que permite
          recuperar tudo.
        </p>
        <button type="button" class="cd-botao" (click)="fazerBackup()">
          <cd-icone nome="baixar" [tamanho]="20" />
          Fazer backup agora
        </button>
      </section>
    }
  `,
})
export class LembreteBackup {
  private readonly store = inject(CartaoStore);
  private readonly backups = inject(Backups);
  private readonly avisos = inject(Avisos);

  protected readonly mensagem = computed(() =>
    backupPendente(this.store.temRegistros(), this.store.perfil()?.ultimoBackupEm, this.store.hoje()),
  );

  async fazerBackup(): Promise<void> {
    try {
      const r = await this.backups.salvar();
      if (r !== 'cancelado') this.avisos.info('Backup salvo.');
    } catch (erro) {
      this.avisos.falha(erro, 'Não foi possível gerar o backup.');
    }
  }
}
