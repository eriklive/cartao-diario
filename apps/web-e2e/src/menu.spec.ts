import { expect, test, type Page } from '@playwright/test';
import { configurar, verificarAcessibilidade } from './apoio';
import { abrirMenu, irPeloMenu } from './navegacao';

test.beforeEach(async ({ page }) => {
  await configurar(page, ['Gastar demais']);
});

const botaoMenu = (page: Page) => page.getByRole('button', { name: 'Abrir menu' });
const folhaMenu = (page: Page) => page.getByRole('dialog', { name: 'Menu' });

test('o menu abre com os 6 destinos, marca a tela atual e passa no axe (Hoje e Exportar)', async ({ page }) => {
  await expect(botaoMenu(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(botaoMenu(page)).toHaveAttribute('aria-haspopup', 'dialog');
  // Canto superior direito.
  const caixa = await botaoMenu(page).boundingBox();
  const largura = await page.evaluate(() => window.innerWidth);
  expect(caixa?.width).toBeGreaterThanOrEqual(44);
  expect(caixa?.height).toBeGreaterThanOrEqual(44);
  expect((caixa?.x ?? 0) + (caixa?.width ?? 0)).toBeGreaterThan(largura - 40);
  expect(caixa?.y ?? 999).toBeLessThan(40);

  const nav = await abrirMenu(page);
  await expect(botaoMenu(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(folhaMenu(page).getByRole('heading', { level: 2, name: 'Menu' })).toBeFocused();
  await expect(nav.getByRole('link')).toHaveText([
    'Início',
    'Semana',
    'Histórico',
    'Guia de habilidades',
    'Exportar',
    'Ajustes',
  ]);
  const atual = nav.locator('[aria-current="page"]');
  await expect(atual).toHaveText('Início');
  // A marca não é só cor: barra à esquerda e negrito.
  const estilo = await atual.evaluate((a) => {
    const c = getComputedStyle(a);
    return { barra: c.borderLeftWidth, peso: c.fontWeight };
  });
  expect(estilo).toEqual({ barra: '4px', peso: '700' });
  for (const link of await nav.getByRole('link').all()) {
    // Arredonda: durante a animação de subida da folha a caixa pode vir com fração de subpixel (51,99997).
    expect(Math.round((await link.boundingBox())?.height ?? 0)).toBeGreaterThanOrEqual(52);
  }
  await verificarAcessibilidade(page);
  await page.keyboard.press('Escape');

  await irPeloMenu(page, 'Exportar');
  await abrirMenu(page);
  await expect(folhaMenu(page).locator('[aria-current="page"]')).toHaveText('Exportar');
  await verificarAcessibilidade(page);
});

test('escolher outra tela navega, foca o título e o voltar do sistema volta sem reabrir a folha', async ({ page }) => {
  await irPeloMenu(page, 'Exportar');
  await expect(page).toHaveURL(/\/exportar$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Exportar' })).toBeFocused();

  await irPeloMenu(page, 'Semana');
  await expect(page).toHaveURL(/\/semana$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Fechar a semana' })).toBeFocused();

  await page.goBack();
  await expect(page).toHaveURL(/\/exportar$/);
  await expect(folhaMenu(page)).toHaveCount(0);
  await expect(botaoMenu(page)).toHaveAttribute('aria-expanded', 'false');

  await page.goBack();
  await expect(page).toHaveURL(/\/hoje$/);
  await expect(page.getByRole('heading', { name: 'Olá, Ana' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('fechar, Esc, voltar do sistema, toque fora e a tela atual fecham sem mudar a URL e devolvem o foco', async ({
  page,
}) => {
  await irPeloMenu(page, 'Histórico');
  const url = page.url();

  const fechou = async () => {
    await expect(folhaMenu(page)).toBeHidden();
    await expect(page).toHaveURL(url);
    await expect(botaoMenu(page)).toBeFocused();
    await expect(botaoMenu(page)).toHaveAttribute('aria-expanded', 'false');
  };

  await abrirMenu(page);
  await folhaMenu(page).getByRole('button', { name: 'Fechar menu' }).click();
  await fechou();

  await abrirMenu(page);
  await page.keyboard.press('Escape');
  await fechou();

  await abrirMenu(page);
  await page.goBack();
  await fechou();

  await abrirMenu(page);
  await page.mouse.click(10, 10);
  await fechou();

  const nav = await abrirMenu(page);
  await nav.getByRole('link', { name: 'Histórico' }).click();
  await fechou();

  // Nenhuma entrada sobrou: o voltar sai do Histórico de volta para Hoje.
  await page.goBack();
  await expect(page).toHaveURL(/\/hoje$/);
});

test('só com teclado: abre com Enter, prende o foco e fecha com Esc', async ({ page }) => {
  await botaoMenu(page).focus();
  await page.keyboard.press('Enter');
  await expect(folhaMenu(page)).toBeVisible();
  // O foco entra pelo título da folha.
  await expect(folhaMenu(page).getByRole('heading', { level: 2, name: 'Menu' })).toBeFocused();
  // O Tab percorre só a folha (e, depois do último item, a interface do navegador): a tela por trás é inerte.
  const focados = new Set<string>();
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Tab');
    focados.add(
      await page.evaluate(() => {
        const ativo = document.activeElement;
        if (!ativo || ativo === document.body) return 'fora do documento';
        return ativo.closest('dialog') ? (ativo.getAttribute('aria-label') ?? ativo.textContent?.trim() ?? '') : 'TELA';
      }),
    );
  }
  expect(focados).not.toContain('TELA');
  expect(focados).toContain('Fechar menu');
  expect(focados).toContain('Ajustes');
  await page.keyboard.press('Escape');
  await expect(folhaMenu(page)).toBeHidden();
  await expect(botaoMenu(page)).toBeFocused();

  await page.keyboard.press('Space');
  await expect(folhaMenu(page)).toBeVisible();
  await expect(folhaMenu(page).getByRole('heading', { level: 2, name: 'Menu' })).toBeFocused();
});

test('telas principais têm o menu; telas internas só o voltar; não há barra de abas', async ({ page }) => {
  for (const caminho of [
    './hoje',
    './semana',
    './semana/2026-10-05',
    './historico',
    './habilidades',
    './exportar',
    './ajustes',
  ]) {
    await page.goto(caminho);
    await expect(botaoMenu(page)).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Principal', exact: true })).toHaveCount(0);
  }
  await page.goto('./semana/anteriores');
  await expect(page).toHaveURL(/\/historico$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Histórico' })).toBeVisible();

  await page.goto('./ajustes/comportamentos');
  await expect(page.getByRole('heading', { level: 1, name: 'Meus comportamentos' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Voltar aos ajustes' })).toBeVisible();
  await expect(botaoMenu(page)).toHaveCount(0);

  await page.goto('./dia/2026-10-18');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Voltar ao início' })).toBeVisible();
  await expect(botaoMenu(page)).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Principal', exact: true })).toHaveCount(0);
});
