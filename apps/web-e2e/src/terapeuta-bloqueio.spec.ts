import { expect, test, type Page } from '@playwright/test';
import { AGORA, configurar, verificarAcessibilidade } from './apoio';
import { criarModo, desbloquear, mudarVisibilidade, tituloDe } from './terapeuta';

const capa = (page: Page) => page.locator('cd-capa-privacidade');

/** Relógio controlável desde o começo, para o tempo fora e sem uso. */
async function abrirModo(page: Page): Promise<void> {
  await configurar(page);
  await page.clock.install({ time: AGORA });
  await criarModo(page);
}

test('sair do app cobre a tela; volta em 30 s é a mesma tela; depois de 61 s, o PIN', async ({ page }) => {
  await abrirModo(page);
  await mudarVisibilidade(page, 'hidden');
  await expect(capa(page)).toBeVisible();
  await page.clock.fastForward(30_000);
  await mudarVisibilidade(page, 'visible');
  await expect(capa(page)).toBeHidden();
  await expect(tituloDe(page, 'Olá')).toBeVisible();

  await mudarVisibilidade(page, 'hidden');
  await page.clock.fastForward(61_000);
  await mudarVisibilidade(page, 'visible');
  await expect(tituloDe(page, 'Digite seu PIN')).toBeVisible();
  await expect(capa(page)).toBeHidden();
  await expect(page.getByText('Olá')).toHaveCount(0);
});

test('sem uso: aviso aos 4 min 30 s, "Continuar usando" adia; sem toque, bloqueia aos 5 min', async ({ page }) => {
  await abrirModo(page);
  const aviso = page.getByRole('alert').filter({ hasText: 'O modo vai bloquear em 30 s.' });
  await page.clock.runFor(271_000);
  await expect(aviso).toBeVisible();
  await verificarAcessibilidade(page);
  await page.getByRole('button', { name: 'Continuar usando' }).click();
  await expect(aviso).toHaveCount(0);
  await page.clock.runFor(200_000);
  await expect(tituloDe(page, 'Olá')).toBeVisible();
  await page.clock.runFor(101_000);
  await expect(tituloDe(page, 'Digite seu PIN')).toBeVisible();
});

test('o cadeado bloqueia na hora, anuncia e, depois do PIN, volta ao modo', async ({ page }) => {
  await configurar(page);
  await criarModo(page);
  await page.getByRole('button', { name: 'Bloquear agora' }).click();
  await expect(tituloDe(page, 'Digite seu PIN')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Modo bloqueado.' })).toBeVisible();
  await desbloquear(page);
  await expect(tituloDe(page, 'Olá')).toBeVisible();
});

test('bloquear numa aba bloqueia a outra', async ({ page, context }) => {
  await configurar(page);
  await criarModo(page);
  const outra = await context.newPage();
  await outra.goto('./terapeuta');
  await desbloquear(outra);
  await expect(tituloDe(outra, 'Olá')).toBeVisible();

  await page.bringToFront();
  await page.getByRole('button', { name: 'Bloquear agora' }).click();
  await expect(tituloDe(outra, 'Digite seu PIN')).toBeVisible();
});

test('voltar para o diário bloqueia o modo', async ({ page }) => {
  await configurar(page);
  await criarModo(page);
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeVisible();
  await page.goForward();
  await expect(tituloDe(page, 'Digite seu PIN')).toBeVisible();
});

test('Ajustes: "Imediatamente" vale na hora; sair e voltar pede o PIN', async ({ page }) => {
  await configurar(page);
  await criarModo(page);
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Ajustes' }).click();
  await expect(tituloDe(page, 'Ajustes')).toBeVisible();
  await expect(page.getByText('Ao sair: 1 min · Sem uso: 5 min')).toBeVisible();
  await verificarAcessibilidade(page);

  await page.getByRole('link', { name: 'Bloqueio automático' }).click();
  await expect(tituloDe(page, 'Bloqueio automático')).toBeVisible();
  await verificarAcessibilidade(page);
  await page.getByRole('radio', { name: 'Imediatamente' }).check();
  await expect(page.getByRole('status').filter({ hasText: 'Salvo.' })).toBeVisible();

  await mudarVisibilidade(page, 'hidden');
  await mudarVisibilidade(page, 'visible');
  await expect(tituloDe(page, 'Digite seu PIN')).toBeVisible();
  await desbloquear(page);
  await expect(page.getByRole('radio', { name: 'Imediatamente' })).toBeChecked();
  await page.getByRole('link', { name: 'Voltar' }).click();
  await expect(page.getByText('Ao sair: imediatamente · Sem uso: 5 min')).toBeVisible();
});

test('voltar no histórico até uma porta bloqueia: avançar pede o PIN', async ({ page }) => {
  await configurar(page);
  await criarModo(page);
  await page.getByRole('button', { name: 'Bloquear agora' }).click();
  await page.getByRole('link', { name: 'Esqueci o PIN' }).click();
  await page.getByRole('link', { name: 'Tentar o PIN de novo' }).click();
  await desbloquear(page);
  await expect(tituloDe(page, 'Olá')).toBeVisible();

  await page.goBack();
  await expect(tituloDe(page, 'Esqueci o PIN')).toBeVisible();
  await page.goForward();
  await expect(tituloDe(page, 'Digite seu PIN')).toBeVisible();
});
