import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { configurar, verificarAcessibilidade } from './apoio';
import { SENHA_BACKUP, arquivoDeBackup, perfil } from './backup-do-modo';
import { criarModo, criarPinNovo, desbloquear, digitar, restaurarEmAparelhoNovo, tituloDe } from './terapeuta';

const SENHA = SENHA_BACKUP;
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

test('restaurar no aparelho, em outro aparelho e depois de esquecer o PIN', async ({ page, browser, baseURL }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  await criarModo(page);
  await page.goto('./terapeuta/ajustes/backup/fazer');
  await desbloquear(page);
  await page.getByLabel('Senha do backup', { exact: true }).fill(SENHA);
  await page.getByLabel('Digite a senha de novo').fill(SENHA);
  await page.getByLabel('Guardei a senha num lugar seguro.').check();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Gerar backup cifrado' }).click(),
  ]);
  const caminho = await download.path();

  // Modo aberto, em 4.10: escolhe o arquivo, confirma e substitui.
  await expect(page.getByText('Último backup: hoje')).toBeVisible();
  await page.getByLabel('Restaurar backup').setInputFiles(caminho);
  await expect(tituloDe(page, 'Restaurar backup cifrado')).toBeVisible();
  await page.getByLabel('Senha do backup').fill(SENHA);
  await page.getByRole('button', { name: 'Abrir', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await page.getByRole('button', { name: 'Substituir' }).click();
  await expect(page.getByText('Backup restaurado.', { exact: true })).toBeVisible();
  await expect(tituloDe(page, 'Olá')).toBeVisible();

  const novo = await browser.newContext({ baseURL });
  const outro = await novo.newPage();
  await outro.goto('./terapeuta/restaurar');
  await expect(tituloDe(outro, 'Restaurar backup cifrado')).toBeVisible();
  await verificarAcessibilidade(outro);
  await outro.getByLabel('Escolher arquivo').setInputFiles({
    name: 'diario.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"app":"cartao-diario","schemaVersion":3}'),
  });
  await expect(outro.getByText('Este é um backup do diário pessoal.')).toBeVisible();
  await outro.getByLabel('Escolher arquivo').setInputFiles(caminho);
  await outro.getByLabel('Senha do backup').fill('senha que não é a certa');
  await outro.getByRole('button', { name: 'Abrir', exact: true }).click();
  await expect(outro.getByText('Senha incorreta ou arquivo danificado. Nada foi alterado.')).toBeVisible();
  await verificarAcessibilidade(outro);
  await outro.getByLabel('Senha do backup').fill(SENHA);
  await outro.getByRole('button', { name: 'Abrir', exact: true }).click();
  await expect(outro.getByText('Depois, você vai criar um PIN para este celular.')).toBeVisible();
  await verificarAcessibilidade(outro);
  await outro.getByRole('button', { name: 'Continuar' }).click();
  await criarPinNovo(outro, '730164');
  await expect(outro.getByText('Os dados agora estão protegidos pelo seu PIN novo.')).toBeVisible();
  await expect(tituloDe(outro, 'Olá')).toBeVisible();

  // Esqueci o PIN: os dados bloqueados só são substituídos com o PIN novo confirmado.
  await outro.reload();
  await outro.getByRole('link', { name: 'Esqueci o PIN' }).click();
  await outro.getByRole('link', { name: /Restaurar um backup cifrado/ }).click();
  await outro.getByLabel('Escolher arquivo').setInputFiles(caminho);
  await outro.getByLabel('Senha do backup').fill(SENHA);
  await outro.getByRole('button', { name: 'Abrir', exact: true }).click();
  await outro.getByRole('button', { name: 'Substituir' }).click();
  await expect(tituloDe(outro, 'Crie um PIN novo')).toBeVisible();
  // Desiste no meio: o PIN anterior continua valendo.
  await outro.goto('./terapeuta');
  await digitar(outro, '730164');
  await outro.getByRole('button', { name: 'Desbloquear' }).click();
  await expect(tituloDe(outro, 'Olá')).toBeVisible();
  await novo.close();
});

test('backup do modo no restaurar do diário leva à restauração do modo', async ({ page }) => {
  await configurar(page);
  await irParaAjustesDoDiario(page);
  const dia = new Date('2026-10-18T12:00:00Z');
  await page.getByLabel('Restaurar', { exact: true }).setInputFiles(await arquivoDeBackup([perfil(dia)], dia));
  await expect(page.getByText('Este é um backup do modo terapeuta.')).toBeVisible();
  await page.getByRole('button', { name: 'Restaurar no modo terapeuta' }).click();
  await expect(page.getByText('Arquivo: cartao-diario-terapeuta.backup')).toBeVisible();
});

test('lembrete de backup no Início: 8 dias depois, com mudança; bloqueado, nada aparece', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-10-18T12:00:00Z') });
  const exportado = new Date('2026-10-18T12:00:00Z');
  const mudanca = perfil(exportado, { ultimaMudancaEm: '2026-10-18T13:00:00.000Z' });
  await restaurarEmAparelhoNovo(page, await arquivoDeBackup([mudanca], exportado));
  const lembrete = page.getByRole('heading', { name: 'Faça um backup cifrado' });
  await expect(tituloDe(page, 'Olá')).toBeVisible();
  await expect(lembrete).toHaveCount(0);

  await page.clock.setSystemTime(new Date('2026-10-26T12:00:00Z'));
  await page.reload();
  await expect(tituloDe(page, 'Digite seu PIN')).toBeVisible();
  await expect(lembrete).toHaveCount(0);
  await desbloquear(page);
  await expect(page.getByText('há 8 dias')).toBeVisible();
  await verificarAcessibilidade(page);
  await page.getByRole('link', { name: 'Fazer backup agora' }).click();
  await expect(tituloDe(page, 'Fazer backup cifrado')).toBeVisible();
});
