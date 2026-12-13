import { expect, test, type Page } from '@playwright/test';
import { configurar, verificarAcessibilidade } from './apoio';

test.beforeEach(async ({ page }) => {
  await configurar(page);
  await page.goto('./dia/2026-10-18');
  await page.getByRole('button', { name: /^Tolerância ao Mal-estar/ }).click();
});

const abrirTip = async (page: Page) => {
  await page.getByRole('button', { name: 'O que é TIP?' }).click();
  const folha = page.getByRole('dialog', { name: 'TIP' });
  await expect(folha).toBeVisible();
  return folha;
};

test('o (?) de TIP abre a explicação completa numa folha, sem marcar nada', async ({ page }) => {
  await expect(page.getByText('Não lembra o que é? Toque no (?) ao lado do nome.')).toBeVisible();
  const folha = await abrirTip(page);
  for (const texto of [
    'Tolerância ao Mal-estar',
    'O que quer dizer',
    'Para que serve',
    'Quando usar',
    'Cuide da sua saúde',
  ]) {
    await expect(folha.getByText(texto, { exact: true })).toBeVisible();
  }
  await expect(folha.getByRole('heading', { name: 'TIP' })).toBeFocused();
  await expect(folha.getByRole('link', { name: /CVV 188/ })).toHaveAttribute('href', 'tel:188');
  await expect(folha.getByRole('button', { name: 'Fechar' })).toBeVisible();
  await verificarAcessibilidade(page);
  await folha.getByRole('button', { name: 'Fechar' }).click();
  await expect(page.getByRole('button', { name: 'TIP', exact: true })).toHaveAttribute('aria-pressed', 'false');
});

test('fechar por Fechar, Esc, toque fora e voltar mantém URL, aba, rolagem, marcação e foco no (?)', async ({
  page,
}) => {
  const tip = page.getByRole('button', { name: 'TIP', exact: true });
  await tip.click();
  await expect(tip).toHaveAttribute('aria-pressed', 'true');
  const explicar = page.getByRole('button', { name: 'O que é TIP?' });
  await explicar.scrollIntoViewIfNeeded();
  const url = page.url();
  const rolagem = await page.evaluate(() => window.scrollY);

  const fecharPor: Record<string, (folha: ReturnType<Page['getByRole']>) => Promise<void>> = {
    Fechar: (folha) => folha.getByRole('button', { name: 'Fechar' }).click(),
    Esc: () => page.keyboard.press('Escape'),
    'toque fora': () => page.mouse.click(10, 10),
    voltar: async () => {
      await page.goBack();
    },
  };
  for (const [forma, fechar] of Object.entries(fecharPor)) {
    const folha = await abrirTip(page);
    await fechar(folha);
    await expect(folha, forma).toBeHidden();
    expect(page.url(), forma).toBe(url);
    await expect(explicar, forma).toBeFocused();
    await expect(tip, forma).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: /^Tolerância ao Mal-estar/ }), forma).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - rolagem), forma).toBeLessThanOrEqual(2);
  }

  await page.reload();
  await page.getByRole('button', { name: /^Tolerância ao Mal-estar/ }).click();
  await expect(page.getByRole('button', { name: 'TIP', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('tocar no nome marca e não abre folha; "Outra" não tem (?) e fica alinhada', async ({ page }) => {
  await page.getByRole('button', { name: 'TIP', exact: true }).click();
  await expect(page.getByRole('button', { name: 'TIP', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await expect(page.getByRole('button', { name: 'O que é Outra?' })).toHaveCount(0);
  const itemOutra = page
    .locator('ul.chips .item')
    .filter({ has: page.getByRole('button', { name: 'Outra', exact: true }) });
  const vazio = await itemOutra.locator('.explicar--vazio').boundingBox();
  expect(vazio?.width).toBe(44);
  // O chip "Outra" tem a mesma largura dos chips com (?).
  const larguraOutra = (await page.getByRole('button', { name: 'Outra', exact: true }).boundingBox())?.width;
  const larguraTip = (await page.getByRole('button', { name: 'TIP', exact: true }).boundingBox())?.width;
  expect(larguraOutra).toBe(larguraTip);
});

test('o (?) mede 44 × 44 e fica a pelo menos 8 px do botão de marcar', async ({ page }) => {
  const marcar = await page.getByRole('button', { name: 'TIP', exact: true }).boundingBox();
  const explicar = await page.getByRole('button', { name: 'O que é TIP?' }).boundingBox();
  expect(explicar?.width ?? 0).toBeGreaterThanOrEqual(44);
  expect(explicar?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect((explicar?.x ?? 0) - ((marcar?.x ?? 0) + (marcar?.width ?? 0))).toBeGreaterThanOrEqual(8);
});

test('com busca ativa, os resultados têm (?) e fechar a folha mantém o texto da busca', async ({ page }) => {
  const campo = page.getByRole('searchbox', { name: 'Buscar habilidade' });
  await campo.fill('tip');
  await expect(page.getByText('1 habilidade encontrada')).toBeVisible();
  const folha = await abrirTip(page);
  await folha.getByRole('button', { name: 'Fechar' }).click();
  await expect(campo).toHaveValue('tip');
  await expect(page.getByRole('button', { name: 'O que é TIP?' })).toBeFocused();
});

test('só com o teclado: Tab até o (?), Enter abre, Esc fecha e o foco volta', async ({ page }) => {
  await page.getByRole('button', { name: 'TIP', exact: true }).focus();
  await page.keyboard.press('Tab');
  const explicar = page.getByRole('button', { name: 'O que é TIP?' });
  await expect(explicar).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'TIP' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'TIP' })).toBeHidden();
  await expect(explicar).toBeFocused();
  await expect(page.getByRole('button', { name: 'TIP', exact: true })).toHaveAttribute('aria-pressed', 'false');
});
