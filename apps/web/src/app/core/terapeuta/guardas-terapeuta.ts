import { inject } from '@angular/core';
import { RedirectCommand, Router, type CanActivateChildFn, type CanActivateFn } from '@angular/router';
import { CartaoStore } from '../dados/cartao-store';
import { SessaoTerapeuta } from './sessao-terapeuta';

export const ROTA_INICIO_MODO = '/terapeuta';
export const ROTA_DESBLOQUEAR = '/terapeuta/desbloquear';

/** Telas sem dado nenhum, abertas com o modo bloqueado ou inexistente. */
const PORTAS: readonly string[] = ['comecar', 'desbloquear', 'esqueci-pin', 'recomecar', 'restaurar'];

/** Só volta para dentro do modo, nunca para uma porta; qualquer outra coisa vai para o Início do modo. */
export function voltaValida(volta: unknown): string {
  if (typeof volta !== 'string' || !volta.startsWith(`${ROTA_INICIO_MODO}/`)) return ROTA_INICIO_MODO;
  const segmentos = volta.split(/[?#]/)[0].split('/').slice(2);
  const fora = segmentos.some((s) => s === '.' || s === '..') || PORTAS.includes(segmentos[0]?.split(';')[0] ?? '');
  return fora || !segmentos[0] ? ROTA_INICIO_MODO : volta;
}

async function sessaoCarregada(): Promise<SessaoTerapeuta> {
  const sessao = inject(SessaoTerapeuta);
  await sessao.carregar();
  return sessao;
}

/**
 * Portas com o modo já criado. Sem o modo, levam a Hoje, sem mensagem que
 * revele que ele existe em algum lugar. Entrar numa porta bloqueia: nelas o
 * bloqueio automático não roda, então a sessão não pode ficar aberta (ex.:
 * voltar no histórico até "Esqueci o PIN" depois de desbloquear).
 */
export const exigeModoAtivo: CanActivateFn = async () => {
  const router = inject(Router);
  const sessao = await sessaoCarregada();
  if (sessao.estado() === 'desbloqueado') sessao.bloquear('ausencia');
  return sessao.estado() === 'inexistente' ? router.parseUrl('/hoje') : true;
};

export const exigeModoInexistente: CanActivateFn = async () => {
  const router = inject(Router);
  const sessao = await sessaoCarregada();
  return sessao.estado() === 'inexistente' ? true : router.parseUrl(ROTA_INICIO_MODO);
};

/** Bloqueado: vai para a tela do PIN no lugar da entrada atual do histórico. */
export const exigeModoDesbloqueado: CanActivateChildFn = async (_rota, estado) => {
  const router = inject(Router);
  const sessao = await sessaoCarregada();
  if (sessao.estado() === 'desbloqueado') return true;
  if (sessao.estado() === 'inexistente') return router.parseUrl('/hoje');
  const volta = voltaValida(estado.url);
  const destino = router.createUrlTree([ROTA_DESBLOQUEAR], {
    queryParams: volta === ROTA_INICIO_MODO ? {} : { volta },
  });
  return new RedirectCommand(destino, { replaceUrl: true });
};

/**
 * Abertura do app (`/`): vai para o último modo usado (RN7). Sem diário
 * configurado e com o modo criado, é o modo. Sem o modo, segue como sempre.
 */
export const abreNoUltimoModo: CanActivateFn = async () => {
  const router = inject(Router);
  const diario = inject(CartaoStore);
  const sessao = await sessaoCarregada();
  if (sessao.estado() === 'inexistente') return router.parseUrl('/hoje');
  await diario.aguardarCarga();
  const semDiario = !diario.configurado() && !diario.erro();
  const noModo = semDiario || (await sessao.ultimoModo()) === 'terapeuta';
  return router.parseUrl(noModo ? ROTA_DESBLOQUEAR : '/hoje');
};

/** Entrou no diário: é para ele que o app abre da próxima vez. Nunca impede a entrada. */
export const anotaModoDiario: CanActivateFn = async () => {
  const sessao = await sessaoCarregada();
  await sessao.lembrarModo('diario');
  return true;
};
