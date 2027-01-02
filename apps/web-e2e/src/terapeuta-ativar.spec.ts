import { expect, test } from '@playwright/test';
import { configurar, verificarAcessibilidade } from './apoio';
import { PIN, desbloquear, digitar, tituloDe } from './terapeuta';

test('ativar o modo: Sobre, PIN e nome; Início com o nome e a tela Sobre o modo', async ({ page }) => {
  await configurar(page);
  await page.goto('./terapeuta/comecar?de=ajustes');
  await expect(tituloDe(page, 'Organize seus pacientes, só neste aparelho')).toBeFocused();
  await expect(page.getByRole('img', { name: 'Passo 1 de 3' })).toBeVisible();
  await verificarAcessibilidade(page);

  // "Agora não" volta à origem, sem criar nada.
  await page.getByRole('button', { name: 'Agora não' }).click();
  await page.waitForURL('**/ajustes');
  await page.goto('./terapeuta');
  await page.waitForURL('**/hoje');

  await page.goto('./terapeuta/comecar');
  await page.getByRole('button', { name: 'Continuar e criar PIN' }).click();
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Entendi').check();
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Criar PIN' }).click();
  await expect(tituloDe(page, 'PIN criado. Como quer ser chamado(a)?')).toBeFocused();
  await verificarAcessibilidade(page);
  await page.getByRole('textbox').fill('Fernanda');
  await page.getByRole('button', { name: 'Começar' }).click();
  await expect(tituloDe(page, 'Olá, Fernanda')).toBeVisible();

  await page.goto('./terapeuta/sobre');
  await desbloquear(page);
  await expect(page.getByRole('heading', { name: 'Como os dados são protegidos' })).toBeVisible();
  await verificarAcessibilidade(page);
});
