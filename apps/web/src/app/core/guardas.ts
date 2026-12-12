import { inject } from '@angular/core';
import { Router, type CanActivateFn, type CanDeactivateFn } from '@angular/router';
import { DataLocalSchema } from '@cartao/shared/models';
import { podeEditarDia, somarDias } from '@cartao/shared/domain';
import { CartaoStore } from './dados/cartao-store';

/** Telas do app: só depois do primeiro acesso. */
export const exigeConfiguracao: CanActivateFn = async () => {
  const store = inject(CartaoStore);
  const router = inject(Router);
  await store.aguardarCarga();
  return store.configurado() || store.erro() ? true : router.parseUrl('/boas-vindas');
};

/** Primeiro acesso: só enquanto não foi concluído. */
export const exigeSemConfiguracao: CanActivateFn = async () => {
  const store = inject(CartaoStore);
  const router = inject(Router);
  await store.aguardarCarga();
  return store.configurado() ? router.parseUrl('/hoje') : true;
};

/**
 * Abre a página do dia (em edição ou em leitura). Data inválida, futura ou
 * anterior ao começo do diário vai para Hoje, sem aviso. Dias da janela de
 * edição abrem sempre, mesmo antes do começo (a pessoa pode preencher dias
 * anteriores ao primeiro acesso).
 */
export const exigeDiaValido: CanActivateFn = async (rota) => {
  const store = inject(CartaoStore);
  const router = inject(Router);
  await store.aguardarCarga();
  return diaPodeAbrir(rota.paramMap.get('data') ?? '', store.hoje(), store.primeiroDia())
    ? true
    : router.parseUrl('/hoje');
};

/** A data da rota abre a página: na janela de edição ou entre o começo do diário e hoje. */
export function diaPodeAbrir(data: string, hoje: string, primeiroDia: string): boolean {
  // "2026-02-30" passa no formato, mas não existe: o calendário a normaliza para outro dia.
  if (!DataLocalSchema.safeParse(data).success || somarDias(data, 0) !== data || data > hoje) return false;
  return podeEditarDia(data, hoje) || data >= primeiroDia;
}

/** Tela que pode pedir confirmação antes de sair (ex.: gravação com falha pendente). */
export interface SaidaConfirmavel {
  podeSair(): boolean | Promise<boolean>;
}

export const confirmarSaida: CanDeactivateFn<SaidaConfirmavel> = (tela) => tela?.podeSair?.() ?? true;
