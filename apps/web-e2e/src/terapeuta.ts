import { expect, type Page } from '@playwright/test';
import { SENHA_BACKUP } from './backup-do-modo';

export const PIN = '482915';

export const tituloDe = (page: Page, nome: string) => page.getByRole('heading', { level: 1, name: nome });

export async function digitar(page: Page, pin: string): Promise<void> {
  const teclado = page.getByRole('group', { name: 'Teclado numérico' });
  for (const d of pin) await teclado.getByRole('button', { name: d, exact: true }).click();
}

export async function criarModo(page: Page, pin = PIN): Promise<void> {
  await page.goto('./terapeuta/comecar');
  await page.getByRole('button', { name: 'Continuar e criar PIN' }).click();
  await digitar(page, pin);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Entendi').check();
  await digitar(page, pin);
  await page.getByRole('button', { name: 'Criar PIN' }).click();
  await page.getByRole('button', { name: 'Pular' }).click();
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

export interface ArquivoEnviado {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** Aparelho sem o modo: restaura o arquivo, cria o PIN e cai no Início do modo. */
export async function restaurarEmAparelhoNovo(page: Page, arquivo: ArquivoEnviado, pin = PIN): Promise<void> {
  await page.goto('./terapeuta/restaurar');
  await page.getByLabel('Escolher arquivo').setInputFiles(arquivo);
  await page.getByLabel('Senha do backup').fill(SENHA_BACKUP);
  await page.getByRole('button', { name: 'Abrir', exact: true }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await criarPinNovo(page, pin);
  await expect(page.getByText('Os dados agora estão protegidos pelo seu PIN novo.')).toBeVisible();
}

export async function criarPinNovo(page: Page, pin: string): Promise<void> {
  await expect(tituloDe(page, 'Crie um PIN novo')).toBeVisible();
  await digitar(page, pin);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Entendi').check();
  await digitar(page, pin);
  await page.getByRole('button', { name: 'Criar PIN' }).click();
}
