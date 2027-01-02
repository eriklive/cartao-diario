import type { DataLocal } from '@cartao/shared/models';
import { formatarInstante, diasDesde } from '../../../core/tempo';

const diaEMes = (instante: string) => formatarInstante(instante).slice(0, 5);

/** "Último backup: hoje / ontem / dd/mm / nunca" */
export function quandoFoiOBackup(instante: string | undefined, hoje: DataLocal): string {
  if (!instante) return 'nunca';
  const dias = diasDesde(instante, hoje);
  if (dias <= 0) return 'hoje';
  return dias === 1 ? 'ontem' : diaEMes(instante);
}

/** Detalhe do item em Ajustes: "Último: dd/mm" / "Nunca feito". */
export function resumoBackup(instante: string | undefined): string {
  return instante ? `Último: ${diaEMes(instante)}` : 'Nunca feito';
}
