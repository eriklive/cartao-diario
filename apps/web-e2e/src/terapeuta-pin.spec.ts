import { expect, test, type Page } from '@playwright/test';
import { AGORA, abrirNoDia, configurar, verificarAcessibilidade } from './apoio';
import { PIN, criarModo, desbloquear, digitar, tituloDe } from './terapeuta';

test('criar o PIN: erro de PIN fácil, aviso com "Entendi", e o modo só existe depois de criar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await configurar(page);
  await page.goto('./terapeuta/comecar');
  await page.getByRole('button', { name: 'Continuar e criar PIN' }).click();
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
  await expect(page.getByText('Modo terapeuta', { exact: true })).toBeVisible();

  await page.reload();
  await page.waitForURL('**/terapeuta/desbloquear');
  await expect(tituloDe(page, 'Digite seu PIN')).toBeVisible();
  await expect(page).toHaveTitle('Cartão Diário');
  await expect(page.getByText('Olá')).toHaveCount(0);
  await expect(page.getByLabel('PIN', { exact: true })).toBeFocused();
  await verificarAcessibilidade(page);

  await digitar(page, '000001');
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Mais 4 tentativas antes de uma pausa de 30 segundos.' }),
  ).toBeVisible();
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

/** Envia um PIN errado e espera a resposta (o campo volta vazio). */
async function errar(page: Page): Promise<void> {
  await digitar(page, '000001');
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await expect(page.getByLabel('PIN', { exact: true })).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Desbloquear' })).toBeVisible();
}

const passar = (page: Page, segundos: number) => page.clock.setFixedTime(new Date(AGORA.getTime() + segundos * 1000));

test('5 erros: pausa que sobrevive a recarregar e cresce, com o CVV e o diário funcionando', async ({ page }) => {
  await configurar(page);
  await criarModo(page);
  await page.reload();
  for (let i = 0; i < 5; i++) await errar(page);

  const relogio = page.locator('.relogio');
  await expect(relogio).toHaveText('0:30');
  await expect(page.locator('.pausa')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Desbloquear' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '1', exact: true })).toBeDisabled();
  await expect(page.getByRole('link', { name: 'CVV 188' })).toHaveAttribute('href', 'tel:188');
  await verificarAcessibilidade(page);

  await page.reload();
  await expect(relogio).toHaveText('0:30');
  await expect(page.getByRole('button', { name: 'Desbloquear' })).toBeDisabled();

  // Cada erro depois de uma pausa aumenta a próxima: 1 min, 5 min e 15 min.
  let segundos = 0;
  for (const [pausa, proxima] of [
    [30, '1 min'],
    [60, '5 min'],
    [300, '15 min'],
  ] as const) {
    segundos += pausa + 1;
    await passar(page, segundos);
    await expect(page.getByText('Você pode tentar de novo agora.')).toBeVisible();
    await expect(page.getByLabel('PIN', { exact: true })).toBeFocused();
    await errar(page);
    await expect(relogio).toHaveText(proxima);
  }

  await page.getByRole('link', { name: 'Ir para meu diário' }).click();
  await page.waitForURL('**/hoje');
  await expect(tituloDe(page, 'Olá, Ana')).toBeVisible();

  // Nada foi apagado: depois da pausa, o PIN certo abre o modo.
  await passar(page, segundos + 901);
  await page.goto('./terapeuta');
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await expect(tituloDe(page, 'Olá')).toBeVisible();
});

test('sem diário pessoal, a tela do PIN não oferece "Ir para meu diário"', async ({ page }) => {
  await abrirNoDia(page);
  await page.waitForURL('**/boas-vindas');
  await criarModo(page);
  await page.reload();
  for (let i = 0; i < 5; i++) await errar(page);
  await expect(page.locator('.relogio')).toHaveText('0:30');
  await expect(page.getByRole('link', { name: 'Ir para meu diário' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'CVV 188' })).toBeVisible();
});

test('trocar o PIN: depois de bloquear, o antigo falha e o novo abre', async ({ page }) => {
  await configurar(page);
  await criarModo(page);
  await page.goto('./terapeuta/ajustes');
  await desbloquear(page);
  await page.getByRole('link', { name: 'Trocar PIN' }).click();
  await expect(tituloDe(page, 'Trocar PIN')).toBeFocused();
  await verificarAcessibilidade(page);

  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText('Passo 2 de 3')).toBeVisible();
  await digitar(page, '730264');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText('Passo 3 de 3')).toBeVisible();
  await verificarAcessibilidade(page);
  await digitar(page, '730264');
  await page.getByRole('button', { name: 'Trocar PIN' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'PIN trocado.' })).toBeVisible();

  await page.getByRole('button', { name: 'Bloquear agora' }).first().click();
  await desbloquear(page, PIN);
  await expect(page.getByRole('alert').filter({ hasText: 'PIN incorreto.' })).toBeVisible();
  await desbloquear(page, '730264');
  await expect(tituloDe(page, 'Ajustes')).toBeVisible();
});
