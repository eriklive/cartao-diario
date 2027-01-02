import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { configurar, verificarAcessibilidade } from './apoio';
import { criarModo, desbloquear, tituloDe } from './terapeuta';

const SENHA = 'uma frase bem comprida';
const FRASE_NO_DIARIO = 'O backup do diário não leva os dados do modo terapeuta.';

async function irParaAjustesDoDiario(page: Page): Promise<void> {
  await page.goto('./ajustes');
  await expect(tituloDe(page, 'Ajustes')).toBeVisible();
}

async function baixar(page: Page, botao: string): Promise<{ nome: string; texto: string }> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: botao }).click(),
  ]);
  return { nome: download.suggestedFilename(), texto: await readFile(await download.path(), 'utf8') };
}

test('fazer o backup cifrado: baixa o arquivo sem texto aberto; o do diário não leva o modo', async ({ page }) => {
  // Sem compartilhar, para cair no download.
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  await configurar(page);
  await irParaAjustesDoDiario(page);
  await expect(page.getByText(FRASE_NO_DIARIO)).toHaveCount(0);
  await criarModo(page);

  await page.goto('./terapeuta/ajustes');
  await desbloquear(page);
  await expect(page.getByText('Nunca feito')).toBeVisible();
  await page.getByRole('link', { name: /Backup cifrado/ }).click();
  await expect(page.getByText('Último backup: nunca')).toBeVisible();
  await verificarAcessibilidade(page);

  await page.getByRole('link', { name: 'Fazer backup cifrado' }).click();
  await expect(tituloDe(page, 'Fazer backup cifrado')).toBeVisible();
  const gerar = page.getByRole('button', { name: 'Gerar backup cifrado' });
  await page.getByLabel('Senha do backup', { exact: true }).fill('curta');
  await expect(page.getByText('Faltam 7 caracteres')).toBeVisible();
  await expect(gerar).toBeDisabled();
  await page.getByLabel('Senha do backup', { exact: true }).fill(SENHA);
  await page.getByLabel('Digite a senha de novo').fill(SENHA);
  await page.getByLabel('Guardei a senha num lugar seguro.').check();
  await verificarAcessibilidade(page);

  const arquivo = await baixar(page, 'Gerar backup cifrado');
  expect(arquivo.nome).toMatch(/^cartao-diario-terapeuta-\d{4}-\d{2}-\d{2}\.backup$/);
  expect(Object.keys(JSON.parse(arquivo.texto))).toEqual(['app', 'formato', 'kdf', 'cifra', 'dados']);
  for (const trecho of ['perfil-terapeuta', 'ativadoEm', 'documentos', SENHA]) {
    expect(arquivo.texto).not.toContain(trecho);
  }
  await expect(page.getByText('Backup salvo em Downloads.')).toBeVisible();
  await expect(page.getByText('Último backup: hoje')).toBeVisible();
  await expect(page.getByText('Mudanças desde então: não')).toBeVisible();

  await irParaAjustesDoDiario(page);
  await expect(page.getByText(FRASE_NO_DIARIO)).toBeVisible();
  const diario = await baixar(page, 'Fazer backup');
  expect(diario.texto).not.toContain('terapeuta-');
  expect(diario.texto).not.toContain('perfil-terapeuta');
});
