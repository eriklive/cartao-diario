import { expect, type Page } from '@playwright/test';

export type DestinoMenu = 'Início' | 'Semana' | 'Histórico' | 'Guia de habilidades' | 'Exportar' | 'Ajustes';

/** Abre a folha do menu principal e devolve a navegação de dentro dela. */
export async function abrirMenu(pagina: Page) {
  await pagina.getByRole('button', { name: 'Abrir menu' }).click();
  const folha = pagina.getByRole('dialog', { name: 'Menu' });
  await expect(folha).toBeVisible();
  return folha.getByRole('navigation', { name: 'Navegação principal' });
}

/** Vai a uma tela principal pelo botão de menu (canto superior direito). */
export async function irPeloMenu(pagina: Page, destino: DestinoMenu): Promise<void> {
  const nav = await abrirMenu(pagina);
  await nav.getByRole('link', { name: destino, exact: true }).click();
  await expect(pagina.getByRole('dialog', { name: 'Menu' })).toHaveCount(0);
}

/** O item do menu marcado como tela atual (abre e fecha o menu com Esc). */
export async function itemAtualDoMenu(pagina: Page): Promise<string | null> {
  const nav = await abrirMenu(pagina);
  const atual = nav.locator('[aria-current="page"]');
  const rotulo = (await atual.count()) ? ((await atual.textContent())?.trim() ?? null) : null;
  await pagina.keyboard.press('Escape');
  await expect(pagina.getByRole('dialog', { name: 'Menu' })).toBeHidden();
  return rotulo;
}
