import { expect, test } from '@playwright/test';
import { configurar, responder, verificarAcessibilidade } from './apoio';

test('adicionar, renomear, arquivar e restaurar comportamentos-alvo', async ({ page }) => {
  await configurar(page, ['Gastar demais']);
  await page.goto('./ajustes/comportamentos');
  await expect(page.getByText('Comportamentos-alvo · 1 de 7')).toBeVisible();
  await verificarAcessibilidade(page);

  await page.getByRole('button', { name: 'Adicionar comportamento-alvo' }).click();
  await page.getByLabel('Nome do novo comportamento-alvo').fill('Brigar');
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(page.getByText('“Brigar” adicionado ao registro do dia.')).toBeVisible();

  await page.getByRole('button', { name: 'Renomear Brigar' }).click();
  await page.getByLabel('Novo nome').fill('Brigar com a família');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Nome atualizado.')).toBeVisible();

  await page.getByRole('button', { name: 'Arquivar Gastar demais' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Arquivar' }).click();
  await expect(page.getByText('“Gastar demais” arquivado.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Arquivados' })).toBeVisible();

  await page.goto('./dia/2026-10-18');
  await expect(page.getByRole('button', { name: 'Marcar Brigar com a família' })).toBeVisible();
  await expect(page.getByText('Gastar demais')).toBeHidden();

  await page.getByRole('link', { name: 'Gerenciar' }).click();
  await page.getByRole('button', { name: 'Restaurar Gastar demais' }).click();
  await expect(page.getByText('“Gastar demais” voltou ao registro do dia.')).toBeVisible();
});

test('limite de 7 comportamentos-alvo ativos', async ({ page }) => {
  await configurar(page, ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7']);
  await page.goto('./ajustes/comportamentos');
  await expect(page.getByText('Comportamentos-alvo · 7 de 7')).toBeVisible();
  await expect(page.getByText('Você chegou ao limite de 7')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Adicionar comportamento-alvo' })).toBeHidden();
  await page.goto('./dia/2026-10-18');
  await expect(page.getByRole('button', { name: 'Novo comportamento-alvo' })).toBeHidden();
  await expect(page.getByText('Você já tem 7 comportamentos-alvo. Para trocar, use Gerenciar.')).toBeVisible();
  // O link antigo também não abre a folha no limite.
  await page.goto('./dia/2026-10-18/novo');
  await expect(page).toHaveURL(/\/dia\/2026-10-18$/);
  await expect(page.getByRole('dialog', { name: 'Novo comportamento-alvo' })).toBeHidden();
});

test('ocultar e mostrar “Usar drogas” sem perder registros', async ({ page }) => {
  await configurar(page, ['Gastar demais']);
  await page.goto('./dia/2026-10-16');
  await responder(page, 'Usar drogas', { intensidade: 2, seguiu: false });

  await page.goto('./ajustes/comportamentos');
  await expect(page.getByRole('heading', { name: 'Impulsos do cartão', exact: true })).toBeVisible();
  await expect(page.getByText('Sempre no cartão')).toHaveCount(2);
  await expect(page.getByRole('switch')).toHaveCount(1);
  const interruptor = page.getByRole('switch', { name: 'Mostrar “Usar drogas” no registro' });
  await expect(interruptor).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('Aparece no registro')).toBeVisible();
  await verificarAcessibilidade(page);

  // Manter não muda nada e devolve o foco ao interruptor.
  await interruptor.click();
  const dialogo = page.getByRole('dialog', { name: 'Ocultar “Usar drogas”?' });
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByRole('button', { name: 'Manter' })).toBeFocused();
  await verificarAcessibilidade(page);
  await dialogo.getByRole('button', { name: 'Manter' }).click();
  await expect(dialogo).toBeHidden();
  await expect(interruptor).toHaveAttribute('aria-checked', 'true');
  await expect(interruptor).toBeFocused();

  // Só pelo teclado: Espaço no interruptor e Enter em Ocultar.
  await page.keyboard.press('Space');
  await expect(dialogo).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(dialogo.getByRole('button', { name: 'Ocultar' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('“Usar drogas” não aparece mais no registro.')).toBeVisible();
  await expect(interruptor).toHaveAttribute('aria-checked', 'false');
  await expect(interruptor).toBeFocused();
  await expect(page.getByText('Oculto no registro. Seus registros continuam guardados.')).toBeVisible();
  await verificarAcessibilidade(page);

  // Desfazer volta ao registro.
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByText('“Usar drogas” voltou ao registro.')).toBeVisible();
  await expect(interruptor).toHaveAttribute('aria-checked', 'true');

  await interruptor.click();
  await dialogo.getByRole('button', { name: 'Ocultar' }).click();
  await expect(interruptor).toHaveAttribute('aria-checked', 'false');
  // Espera a gravação (o aviso só aparece depois dela; o anterior saiu com o Desfazer) antes de sair da tela.
  await expect(page.getByText('“Usar drogas” não aparece mais no registro.')).toBeVisible();

  // Some da página do dia, menos no dia que já tem resposta.
  await page.goto('./dia/2026-10-18');
  await expect(page.getByRole('button', { name: 'Marcar Me ferir' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Usar drogas/ })).toHaveCount(0);
  await page.goto('./dia/2026-10-16');
  await expect(page.getByRole('button', { name: 'Desmarcar Usar drogas' })).toBeVisible();
  await expect(page.getByText('Oculto no registro. Aparece aqui porque este dia já tem resposta.')).toBeVisible();

  await page.goto('./ajustes');
  await expect(page.getByText('2 impulsos · 1 comportamento-alvo · 1 oculto')).toBeVisible();

  await page.goto('./exportar');
  await expect(
    page.getByText('“Usar drogas” está oculto. Ele só aparece no arquivo nas semanas em que tiver registro.'),
  ).toBeVisible();

  // Religar não pede confirmação.
  await page.goto('./ajustes/comportamentos');
  await page.getByRole('switch', { name: 'Mostrar “Usar drogas” no registro' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('“Usar drogas” voltou ao registro.')).toBeVisible();
  await page.goto('./exportar');
  await expect(page.getByText('“Usar drogas” está oculto.', { exact: false })).toBeHidden();
  await page.goto('./dia/2026-10-18');
  await expect(page.getByRole('button', { name: 'Marcar Usar drogas' })).toBeVisible();
});

test('se a gravação do interruptor falha, ele volta ao estado anterior e aparece o aviso', async ({ page }) => {
  await configurar(page, ['Gastar demais']);
  await page.goto('./ajustes/comportamentos');
  const interruptor = page.getByRole('switch', { name: 'Mostrar “Usar drogas” no registro' });
  await expect(interruptor).toHaveAttribute('aria-checked', 'true');
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<typeof original>) {
      if (this.name === 'comportamentos') throw new DOMException('Cheio', 'QuotaExceededError');
      return original.apply(this, args);
    };
  });

  await interruptor.click();
  await page.getByRole('dialog', { name: 'Ocultar “Usar drogas”?' }).getByRole('button', { name: 'Ocultar' }).click();
  await expect(page.getByText('Não deu para salvar o ajuste. Tente de novo.')).toBeVisible();
  await expect(interruptor).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('Aparece no registro')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('switch', { name: 'Mostrar “Usar drogas” no registro' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
});
