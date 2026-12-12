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

test('o voltar do cabeçalho volta para a tela de onde veio; por link direto, vai para Hoje', async ({ page }) => {
  await page.getByRole('link', { name: 'Ajustes' }).click();
  await expect(page).toHaveURL(/\/ajustes$/);
  // Ainda não há link para o guia (os atalhos são da #32): simula uma navegação
  // de dentro do app, com o navigationId que o Router grava no histórico.
  await page.evaluate(() => {
    history.pushState({ navigationId: 99 }, '', 'habilidades');
    dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  });
  await expect(page.getByRole('heading', { level: 1, name: 'Guia de habilidades' })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await expect(page).toHaveURL(/\/ajustes$/);

  await page.goto('./habilidades');
  await expect(page.getByRole('heading', { level: 1, name: 'Guia de habilidades' })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await expect(page).toHaveURL(/\/hoje$/);
  // Hoje substituiu o guia no histórico: o voltar do sistema não traz o guia de novo.
  await page.goBack();
  await expect(page).not.toHaveURL(/\/habilidades$/);
});
