import { expect, test } from '@playwright/test';
import { configurar, verificarAcessibilidade } from './apoio';
import { criarModo, desbloquear, tituloDe } from './terapeuta';

test('esqueci o PIN: recomeçar apaga só o modo; o diário continua', async ({ page }) => {
  await configurar(page, ['Me isolar']);
  await criarModo(page);
  await page.reload();
  await desbloquear(page, '000001');
  await expect(page.getByRole('alert').filter({ hasText: 'PIN incorreto.' })).toBeVisible();

  await page.getByRole('link', { name: 'Esqueci o PIN' }).click();
  await expect(page.getByText('não existe recuperação por e-mail ou código')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tentar o PIN de novo' })).toBeVisible();
  await verificarAcessibilidade(page);

  await page.getByRole('link', { name: /Recomeçar o modo do zero/ }).click();
  await expect(tituloDe(page, 'Recomeçar o modo')).toBeVisible();
  const apagar = page.getByRole('button', { name: 'Apagar dados do modo' });
  await expect(apagar).toBeDisabled();
  await verificarAcessibilidade(page);
  await page.getByLabel('Para confirmar, digite APAGAR').fill('apagar');
  await apagar.click();

  await page.waitForURL('**/terapeuta/comecar?de=recomecar');
  await expect(page.getByText('Os dados do modo foram apagados. Seu diário pessoal continua igual.')).toBeVisible();

  // O modo não existe mais e o diário está como antes.
  await page.goto('./terapeuta');
  await page.waitForURL('**/hoje');
  await expect(page.getByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Ajustes' }).click();
  await expect(page.getByRole('link', { name: /Meus comportamentos/ })).toContainText(
    '3 impulsos · 1 comportamento-alvo',
  );

  // Recriado, o contador de tentativas começa do zero.
  await criarModo(page);
  await page.reload();
  await desbloquear(page, '000001');
  await expect(page.getByRole('alert').filter({ hasText: 'Mais 4 tentativas' })).toBeVisible();
});
