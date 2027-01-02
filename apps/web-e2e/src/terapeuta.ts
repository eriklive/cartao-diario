import { expect, type Page } from '@playwright/test';

export const PIN = '482915';

export const tituloDe = (page: Page, nome: string) => page.getByRole('heading', { level: 1, name: nome });

export async function digitar(page: Page, pin: string): Promise<void> {
  const teclado = page.getByRole('group', { name: 'Teclado numérico' });
  for (const d of pin) await teclado.getByRole('button', { name: d, exact: true }).click();
}

export async function criarModo(page: Page, pin = PIN): Promise<void> {
  await page.goto('./terapeuta/comecar');
  await digitar(page, pin);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Entendi').check();
  await digitar(page, pin);
  await page.getByRole('button', { name: 'Criar PIN' }).click();
  await expect(tituloDe(page, 'Olá')).toBeVisible();
}

export async function desbloquear(page: Page, pin = PIN): Promise<void> {
  await digitar(page, pin);
  await page.getByRole('button', { name: 'Desbloquear' }).click();
}

/** Simula sair do app (aba em segundo plano) e voltar. */
export async function mudarVisibilidade(page: Page, estado: 'hidden' | 'visible'): Promise<void> {
  await page.evaluate((valor) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => valor });
    document.dispatchEvent(new Event('visibilitychange'));
  }, estado);
}
