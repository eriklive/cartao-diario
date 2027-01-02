/** De onde a pessoa veio para ativar o modo (`?de=`). Lista fechada: a URL não escolhe o destino. */
const ORIGENS: Record<string, string> = {
  'boas-vindas': '/boas-vindas',
  ajustes: '/ajustes',
  recomecar: '/hoje',
};

/** Para onde "Agora não" leva, ou `null` se a origem não é conhecida (volta no histórico). */
export function destinoDaOrigem(de: unknown): string | null {
  return typeof de === 'string' && Object.hasOwn(ORIGENS, de) ? ORIGENS[de] : null;
}
