import { expect, test } from '@playwright/test';
import { configurar } from './apoio';
import { irPeloMenu } from './navegacao';
import { esperarAppEmCache } from './service-worker';
import { criarModo, desbloquear, tituloDe } from './terapeuta';

test('depois da primeira visita o app abre e exporta sem internet', async ({ page, context }) => {
  await configurar(page);
  await esperarAppEmCache(page);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Olá, Ana' })).toBeVisible();
  await irPeloMenu(page, 'Exportar');
  await page.getByRole('button', { name: 'Gerar PDF' }).click();
  await expect(page.getByRole('dialog', { name: 'Arquivo pronto' })).toBeVisible();

  // O guia de habilidades vem com o app: abre sem rede.
  await page.goto('./habilidades');
  await expect(page.getByRole('heading', { level: 1, name: 'Guia de habilidades' })).toBeVisible();
  await page.getByRole('button', { name: 'TIP', exact: true }).click();
  await expect(page.getByText('Cuide da sua saúde')).toBeVisible();

  // O Histórico só lê o que está no aparelho.
  await page.goto('./historico');
  await expect(page.getByRole('heading', { level: 1, name: 'Histórico' })).toBeVisible();
  await expect(page.getByText('Seu diário começa hoje.', { exact: false })).toBeVisible();
});

test('o modo terapeuta desbloqueia, cadastra e abre a ficha sem internet', async ({ page, context }) => {
  await criarModo(page);
  await esperarAppEmCache(page);
  await context.setOffline(true);

  await page.goto('./');
  await desbloquear(page);
  await page.getByRole('link', { name: 'Cadastrar primeiro paciente' }).click();
  await page.getByLabel('Nome ou apelido').fill('Ana');
  await page.getByRole('button', { name: 'Salvar paciente' }).click();
  await expect(tituloDe(page, 'Ana')).toBeVisible();

  await page.reload();
  await desbloquear(page);
  await expect(tituloDe(page, 'Ana')).toBeVisible();
  await expect(page.getByRole('link', { name: /CVV 188/ })).toBeVisible();
});
