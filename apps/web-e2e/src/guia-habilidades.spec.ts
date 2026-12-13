import { expect, test } from '@playwright/test';
import { configurar, verificarAcessibilidade } from './apoio';

test.beforeEach(async ({ page }) => {
  await configurar(page);
});

test('o guia mostra aviso, os 4 módulos com frase, Caminho do Meio, a fonte e nenhuma "Outra"', async ({ page }) => {
  await page.goto('./habilidades');
  await expect(page).toHaveTitle(/^Guia de habilidades/);
  await expect(page.getByRole('heading', { level: 1, name: 'Guia de habilidades' })).toBeVisible();
  await expect(page.getByText('O que é cada uma, em poucas palavras.')).toBeVisible();
  await expect(
    page.getByText('Estes textos ajudam a lembrar. Não substituem o que você aprende na terapia.'),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Atenção Plena',
    'Efetividade Interpessoal',
    'Regulação Emocional',
    'Tolerância ao Mal-estar',
  ]);
  await expect(page.getByText('Estar no agora, percebendo o que acontece, sem julgar.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'Caminho do Meio' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 4, name: 'Dialética' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'TIP' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Outra' })).toHaveCount(0);
  await expect(page.locator('.fonte i')).toHaveText('Treinamento de habilidades em DBT');
  // Nenhuma aba da navegação fica marcada.
  await expect(page.locator('nav a.ativo')).toHaveCount(0);
  await verificarAcessibilidade(page);
});

test('abre e fecha sanfonas, várias ao mesmo tempo; TIP tem aviso de saúde e CVV', async ({ page }) => {
  await page.goto('./habilidades');
  const acao = page.getByRole('button', { name: 'Ação oposta' });
  const tip = page.getByRole('button', { name: 'TIP', exact: true });
  await acao.click();
  await expect(acao).toHaveAttribute('aria-expanded', 'true');
  const corpoAcao = page.locator(`#${await acao.getAttribute('aria-controls')}`);
  await expect(corpoAcao.getByText('Para que serve')).toBeVisible();
  await tip.click();
  await expect(acao).toHaveAttribute('aria-expanded', 'true');
  await expect(tip).toHaveAttribute('aria-expanded', 'true');
  const corpoTip = page.locator(`#${await tip.getAttribute('aria-controls')}`);
  await expect(corpoTip.getByText('Cuide da sua saúde')).toBeVisible();
  await expect(corpoTip.getByRole('link', { name: /CVV 188/ })).toHaveAttribute('href', 'tel:188');
  const caixa = await tip.boundingBox();
  expect(caixa?.height ?? 0).toBeGreaterThanOrEqual(48);
  await verificarAcessibilidade(page);

  await tip.click();
  await expect(tip).toHaveAttribute('aria-expanded', 'false');
  await expect(corpoTip).toBeHidden();

  // A cada visita, tudo fechado.
  await page.goto('./hoje');
  await page.goto('./habilidades');
  await expect(page.locator('[aria-expanded="true"]')).toHaveCount(0);
});

test('pelo Hoje: o atalho abre o guia e o voltar devolve ao Hoje', async ({ page }) => {
  const atalho = page.getByRole('link', { name: /^Guia de habilidades/ });
  await expect(atalho).toContainText('O que é cada uma, em poucas palavras');
  // Logo abaixo de "Fechar a semana".
  const ordem = await page
    .locator('a.atalho')
    .evaluateAll((els) => els.map((e) => e.querySelector('.cd-lista__titulo')?.textContent?.trim()));
  expect(ordem).toEqual(['Fechar a semana', 'Guia de habilidades']);
  await verificarAcessibilidade(page);

  await atalho.click();
  await expect(page).toHaveURL(/\/habilidades$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Guia de habilidades' })).toBeVisible();
  // A navegação continua com as mesmas abas, e nenhuma fica marcada no guia.
  const nav = page.getByRole('navigation');
  await expect(nav.getByRole('link')).toHaveText(['Hoje', 'Semana', 'Exportar', 'Ajustes']);
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await expect(page).toHaveURL(/\/hoje$/);

  // O voltar do sistema também devolve ao Hoje.
  await atalho.click();
  await expect(page).toHaveURL(/\/habilidades$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/hoje$/);
});

test('por Ajustes: a seção "Tratamento" vem antes de "Lembrete", e o voltar do guia devolve a Ajustes', async ({
  page,
}) => {
  await page.getByRole('navigation').getByRole('link', { name: 'Ajustes' }).click();
  await expect(page).toHaveURL(/\/ajustes$/);
  await expect(page.getByRole('heading', { level: 2 })).toContainText(['Registro', 'Tratamento', 'Lembrete']);
  const item = page.getByRole('link', { name: /^Guia de habilidades/ });
  await expect(item).toContainText('O que é cada habilidade');
  await verificarAcessibilidade(page);

  await item.click();
  await expect(page).toHaveURL(/\/habilidades$/);
  await expect(page.getByRole('navigation').locator('[aria-current="page"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await expect(page).toHaveURL(/\/ajustes$/);
});

test('por link direto, o voltar do guia vai para Hoje', async ({ page }) => {
  await page.goto('./habilidades');
  await expect(page.getByRole('heading', { level: 1, name: 'Guia de habilidades' })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await expect(page).toHaveURL(/\/hoje$/);
  // Hoje substituiu o guia no histórico: o voltar do sistema não traz o guia de novo.
  await page.goBack();
  await expect(page).not.toHaveURL(/\/habilidades$/);
});
