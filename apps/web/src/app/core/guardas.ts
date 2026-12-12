import { inject } from '@angular/core';
import { Router, type CanActivateFn, type CanDeactivateFn } from '@angular/router';
import { DataLocalSchema } from '@cartao/shared/models';
import { formatarDiaMes, podeEditarDia, somarDias } from '@cartao/shared/domain';
import { Avisos } from '../ui/avisos';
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
 * Abre a página do dia (em edição ou em leitura). Data que não dá para mostrar
 * não leva a pessoa a outro lugar sem dizer por quê (RN6 da #17): futura ou
 * inválida vai para Hoje, anterior ao começo do diário vai para o Histórico,
 * sempre com um aviso. Dias da janela de edição abrem sempre, mesmo antes do
 * começo (a pessoa pode preencher dias anteriores ao primeiro acesso).
 */
export const exigeDiaValido: CanActivateFn = async (rota) => {
  const store = inject(CartaoStore);
  const router = inject(Router);
  const avisos = inject(Avisos);
  // Com o app recém-aberto pela URL, o começo do diário só é conhecido depois da carga.
  await store.aguardarCarga();
  const desvio = desvioDoDia(rota.paramMap.get('data') ?? '', store.hoje(), store.primeiroDia());
  if (!desvio) return true;
  avisos.info(desvio.aviso);
  return router.parseUrl(desvio.destino);
};

export interface DesvioDoDia {
  destino: '/hoje' | '/historico';
  aviso: string;
}

/** Para onde vai uma data que não abre a página, e com que aviso; `null` se ela abre. */
export function desvioDoDia(data: string, hoje: string, primeiroDia: string): DesvioDoDia | null {
  // "2026-02-30" passa no formato, mas não existe: o calendário a normaliza para outro dia.
  if (!DataLocalSchema.safeParse(data).success || somarDias(data, 0) !== data) {
    return { destino: '/hoje', aviso: 'Não encontramos esse dia. Abrimos hoje.' };
  }
  if (data > hoje) return { destino: '/hoje', aviso: 'Esse dia ainda não chegou. Abrimos hoje.' };
  if (podeEditarDia(data, hoje) || data >= primeiroDia) return null;
  return {
    destino: '/historico',
    aviso: `Seu diário começa em ${formatarDiaMes(primeiroDia)}. Abrimos o histórico.`,
  };
}

/** A data da rota abre a página: na janela de edição ou entre o começo do diário e hoje. */
export function diaPodeAbrir(data: string, hoje: string, primeiroDia: string): boolean {
  return desvioDoDia(data, hoje, primeiroDia) === null;
}

/** Tela que pode pedir confirmação antes de sair (ex.: gravação com falha pendente). */
export interface SaidaConfirmavel {
  podeSair(): boolean | Promise<boolean>;
}

export const confirmarSaida: CanDeactivateFn<SaidaConfirmavel> = (tela) => tela?.podeSair?.() ?? true;
