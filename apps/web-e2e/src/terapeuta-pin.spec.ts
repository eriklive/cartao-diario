import { expect, test, type Page } from '@playwright/test';
import { abrirNoDia, configurar, verificarAcessibilidade } from './apoio';

const PIN = '482915';
const tituloDe = (page: Page, nome: string) => page.getByRole('heading', { level: 1, name: nome });

async function digitar(page: Page, pin: string): Promise<void> {
  const teclado = page.getByRole('group', { name: 'Teclado numérico' });
  for (const d of pin) await teclado.getByRole('button', { name: d, exact: true }).click();
}

async function criarModo(page: Page): Promise<void> {
  await page.goto('./terapeuta/comecar');
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Entendi').check();
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Criar PIN' }).click();
  await expect(tituloDe(page, 'Olá')).toBeVisible();
}

test('criar o PIN: erro de PIN fácil, aviso com "Entendi", e o modo só existe depois de criar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await configurar(page);
  await page.goto('./terapeuta/comecar');
  await expect(tituloDe(page, 'Crie um PIN')).toBeFocused();
  await expect(page.getByRole('img', { name: 'Passo 2 de 3' })).toBeVisible();
  await expect(page).toHaveTitle('Cartão Diário');
  await verificarAcessibilidade(page);

  await digitar(page, '123456');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'fácil de adivinhar' })).toBeVisible();
  await expect(page.getByLabel('PIN', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('PIN', { exact: true })).toBeFocused();

  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(tituloDe(page, 'Digite o PIN de novo')).toBeFocused();
  await digitar(page, PIN);
  await expect(page.getByRole('button', { name: 'Criar PIN' })).toBeDisabled();
  await verificarAcessibilidade(page);
  // Aviso, caixa, campo, teclado e botão cabem sem rolar (RN4).
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const zero = await page.getByRole('button', { name: '0', exact: true }).boundingBox();
  const rodape = await page.locator('.cd-rodape').boundingBox();
  expect((zero?.y ?? 999) + (zero?.height ?? 0)).toBeLessThanOrEqual(rodape?.y ?? 0);

  // Desistiu antes de "Criar PIN": o modo não existe.
  await page.goto('./terapeuta');
  await page.waitForURL('**/hoje');
});

test('recarregar pede o PIN; PIN errado avisa; o certo volta ao modo e o voltar não mostra a tela do PIN', async ({
  page,
}) => {
  await configurar(page);
  await criarModo(page);
  await expect(page).toHaveTitle('Início · Cartão Diário');
  await expect(page.getByText('Modo terapeuta')).toBeVisible();

  await page.reload();
  await page.waitForURL('**/terapeuta/desbloquear');
  await expect(tituloDe(page, 'Digite seu PIN')).toBeVisible();
  await expect(page).toHaveTitle('Cartão Diário');
  await expect(page.getByText('Olá')).toHaveCount(0);
  await expect(page.getByLabel('PIN', { exact: true })).toBeFocused();
  await verificarAcessibilidade(page);

  await digitar(page, '000001');
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'PIN incorreto.' })).toBeVisible();
  await expect(page.getByLabel('PIN', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('PIN', { exact: true })).toBeFocused();
  await verificarAcessibilidade(page);

  await page.keyboard.type(PIN);
  await page.keyboard.press('Enter');
  await expect(tituloDe(page, 'Olá')).toBeFocused();
  await expect(page).toHaveURL(/\/terapeuta$/);

  await page.goBack();
  await expect(tituloDe(page, 'Digite seu PIN')).toHaveCount(0);
});

for (const volta of ['https://exemplo.com', '/hoje']) {
  test(`volta inválida (${volta}) leva ao Início do modo`, async ({ page }) => {
    await abrirNoDia(page);
    await page.waitForURL('**/boas-vindas');
    await criarModo(page);
    await page.goto(`./terapeuta/desbloquear?volta=${encodeURIComponent(volta)}`);
    await digitar(page, PIN);
    await page.getByRole('button', { name: 'Desbloquear' }).click();
    await expect(tituloDe(page, 'Olá')).toBeVisible();
    await expect(page).toHaveURL(/\/terapeuta$/);
  });
}
