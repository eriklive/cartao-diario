import { readFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { configurar, marcarNoDia, responder, verificarAcessibilidade } from './apoio';

/** Lê um arquivo de dentro de um .zip (o .xlsx) pelo diretório central. */
function lerDoZip(zip: Buffer, nome: string): string {
  const fim = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = zip.readUInt32LE(fim + 16);
  for (let n = zip.readUInt16LE(fim + 10); n > 0; n--) {
    const metodo = zip.readUInt16LE(p + 10);
    const tamanho = zip.readUInt32LE(p + 20);
    const nomeLen = zip.readUInt16LE(p + 28);
    const extra = zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    if (zip.toString('utf8', p + 46, p + 46 + nomeLen) === nome) {
      const inicio = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const dados = zip.subarray(inicio, inicio + tamanho);
      return (metodo === 8 ? inflateRawSync(dados) : dados).toString('utf8');
    }
    p += 46 + nomeLen + extra;
  }
  throw new Error(`${nome} não está no arquivo`);
}

async function preencherSemana(page: Page) {
  await configurar(page, ['Gastar demais']);
  await page.goto('./dia/2026-10-14');
  await responder(page, 'Me ferir', { intensidade: 4 });
  await marcarNoDia(page, { habilidades: [['Atenção Plena', 'Mente Sábia']], uso: 7 });
  await page.goto('./dia/2026-10-18');
  await responder(page, 'Gastar demais', { intensidade: 1, seguiu: true });
}

test('fechamento semanal salva sozinho e depois fecha a semana', async ({ page }) => {
  await preencherSemana(page);
  await page.getByRole('link', { name: 'Voltar ao início' }).click();
  await page.getByRole('link', { name: /Fechar a semana/ }).click();
  await expect(page.getByText('12 a 18 out · esta semana')).toBeVisible();
  await expect(page.getByText(/2 de 5 dias preenchidos · maior impulso: Me ferir, 4 \(quarta\)/)).toBeVisible();
  await verificarAcessibilidade(page);

  await page.getByLabel('Tarefa de casa da semana').fill('Praticar TIP');
  await page.getByRole('button', { name: '+2' }).click();
  await page.getByRole('button', { name: 'Aumentar Emoções' }).click();
  await page.getByRole('button', { name: 'Aumentar Emoções' }).click();
  await page.getByLabel('O que é importante seu terapeuta saber na próxima sessão?').fill('Semana difícil.');
  await expect(page.getByText('Rascunho salvo automaticamente.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Tarefa de casa da semana')).toHaveValue('Praticar TIP');
  await expect(page.getByRole('button', { name: '+2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Emoções: 2')).toBeVisible();
  await expect(page.getByText('Preencha antes da sessão.')).toBeVisible();

  await page.getByRole('button', { name: 'Salvar semana' }).click();
  await expect(page.getByText('Semana salva. Já entra na próxima exportação.')).toBeVisible();
  await page.getByRole('link', { name: 'Histórico', exact: true }).click();
  await expect(page).toHaveURL(/\/historico$/);
  await expect(page.getByText('Fechada', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver fechamento' })).toHaveAttribute('href', /\/semana\/2026-10-12$/);
  await expect(page.getByRole('link', { name: 'Semana', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('exporta PDF e planilha gerados no aparelho', async ({ page }) => {
  await preencherSemana(page);
  await page.goto('./exportar');
  await expect(page.getByText('12 a 18 out · 2 dias registrados')).toBeVisible();
  await verificarAcessibilidade(page);

  await page.getByRole('button', { name: 'Gerar PDF' }).click();
  const folha = page.getByRole('dialog', { name: 'Arquivo pronto' });
  await expect(folha.getByText('cartao-diario_2026-10-12_a_2026-10-18.pdf')).toBeVisible();
  const [pdf] = await Promise.all([
    page.waitForEvent('download'),
    folha.getByRole('button', { name: 'Baixar' }).click(),
  ]);
  expect(pdf.suggestedFilename()).toBe('cartao-diario_2026-10-12_a_2026-10-18.pdf');
  const conteudoPdf = await readFile(await pdf.path());
  expect(conteudoPdf.subarray(0, 4).toString()).toBe('%PDF');
  expect(conteudoPdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(2);
  await folha.getByRole('button', { name: 'Fechar' }).click();

  await page.getByText('Últimas 4 semanas').click();
  await page.getByText('XLS', { exact: true }).click();
  await page.getByRole('checkbox', { name: 'Anotações para o terapeuta' }).uncheck();
  await page.getByRole('button', { name: 'Gerar planilha' }).click();
  const [xlsx] = await Promise.all([
    page.waitForEvent('download'),
    folha.getByRole('button', { name: 'Baixar' }).click(),
  ]);
  expect(xlsx.suggestedFilename()).toBe('cartao-diario_2026-09-21_a_2026-10-18.xlsx');
  const planilha = await readFile(await xlsx.path());
  expect(planilha.subarray(0, 2).toString()).toBe('PK');
  const abas = [...lerDoZip(planilha, 'xl/workbook.xml').matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => m[1]);
  expect(abas).toEqual(['Diário', 'Dias', 'Habilidades', 'Semanal', 'Legenda']);
  const textos = lerDoZip(planilha, 'xl/sharedStrings.xml');
  expect(textos).toContain('Uso de habilidades no dia (0–7)');
  expect(textos).toContain('Habilidades marcadas');
  expect(textos).toContain('Subseção');
  expect(textos).toContain('Mente Sábia');
  expect(textos).not.toContain('Habilidades (0–7)');
  expect(textos).toContain('Agiu (S/N)');
  expect(textos).not.toContain('Seguiu');
});

test('anotações do dia só saem na planilha com a opção marcada, que sempre abre desmarcada', async ({ page }) => {
  await preencherSemana(page);
  const anotacao = page.getByRole('textbox', { name: 'Anotação do dia' });
  await anotacao.fill('Diário secreto do domingo');
  await anotacao.blur();
  await expect(page.getByText('Salvo neste celular')).toBeVisible();

  await page.goto('./exportar');
  const opcao = page.getByRole('checkbox', { name: 'Anotações do dia (seu diário)' });
  const ajuda = page.getByText('Quem receber o arquivo vai ler o que você escreveu.');
  await expect(opcao).not.toBeChecked();
  await expect(ajuda).toBeHidden();

  const gerarPlanilha = async () => {
    await page.getByRole('button', { name: 'Gerar planilha' }).click();
    const folha = page.getByRole('dialog', { name: 'Arquivo pronto' });
    const [xlsx] = await Promise.all([
      page.waitForEvent('download'),
      folha.getByRole('button', { name: 'Baixar' }).click(),
    ]);
    const planilha = await readFile(await xlsx.path());
    await folha.getByRole('button', { name: 'Fechar' }).click();
    return lerDoZip(planilha, 'xl/sharedStrings.xml');
  };

  await page.getByText('XLS', { exact: true }).click();
  const sem = await gerarPlanilha();
  expect(sem).not.toContain('Diário secreto do domingo');
  expect(sem).not.toContain('Anotação do dia');

  await opcao.check();
  await expect(ajuda).toBeVisible();
  await expect(opcao).toHaveAccessibleDescription('Quem receber o arquivo vai ler o que você escreveu.');
  await verificarAcessibilidade(page);
  const com = await gerarPlanilha();
  expect(com).toContain('Anotação do dia');
  expect(com).toContain('Diário secreto do domingo');

  await page.getByRole('link', { name: 'Hoje' }).click();
  await page.waitForURL('**/hoje');
  await page.goBack();
  await expect(opcao).not.toBeChecked();
  await expect(ajuda).toBeHidden();
});

test('sem nada em "Incluir" não dá para gerar', async ({ page }) => {
  await configurar(page);
  await page.goto('./exportar');
  for (const nome of [
    'Impulsos, comportamentos-alvo e habilidades usadas',
    'Fechamento semanal',
    'Anotações para o terapeuta',
  ]) {
    await page.getByRole('checkbox', { name: nome }).uncheck();
  }
  await expect(page.getByText('Escolha pelo menos um item.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gerar PDF' })).toBeDisabled();
});

test('a folha do Exportar fecha com o voltar, Esc e toque fora, sem entrada fantasma no histórico', async ({
  page,
}) => {
  await configurar(page, ['Gastar demais']);
  await page.getByRole('link', { name: 'Exportar' }).click();
  await expect(page).toHaveURL(/\/exportar$/);
  const gerar = page.getByRole('button', { name: 'Gerar PDF' });
  const folha = page.getByRole('dialog', { name: 'Arquivo pronto' });

  // Voltar do navegador fecha a folha e não sai do Exportar.
  await gerar.click();
  await expect(folha).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/cd-rolagem-travada/);
  await verificarAcessibilidade(page);
  await page.goBack();
  await expect(folha).toBeHidden();
  await expect(page).toHaveURL(/\/exportar$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Exportar' })).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/cd-rolagem-travada/);

  // Esc fecha e devolve o foco ao botão que abriu.
  await gerar.click();
  await expect(folha).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(folha).toBeHidden();
  await expect(gerar).toBeFocused();

  // Toque fora (no fundo escurecido) fecha.
  await gerar.click();
  await expect(folha).toBeVisible();
  await page.mouse.click(10, 10);
  await expect(folha).toBeHidden();
  await expect(gerar).toBeFocused();

  // Fechar pelo botão consome a entrada: o voltar seguinte sai do Exportar.
  await gerar.click();
  await folha.getByRole('button', { name: 'Fechar' }).click();
  await expect(folha).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/hoje$/);
});

test('a folha cabe em 85% da tela e aparece sem deslizar com movimento reduzido', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await configurar(page);
  await page.setViewportSize({ width: 360, height: 420 });
  await page.goto('./exportar');
  await page.getByRole('button', { name: 'Gerar PDF' }).click();
  const folha = page.getByRole('dialog', { name: 'Arquivo pronto' });
  await expect(folha).toBeVisible();
  await expect(folha).toHaveCSS('animation-name', 'none');
  const caixa = await folha.boundingBox();
  expect(caixa?.height).toBeLessThanOrEqual(420 * 0.85 + 1);
  // O fundo não rola: a rolagem do documento fica presa.
  await expect(page.locator('html')).toHaveCSS('overflow', 'hidden');
  await folha.getByRole('button', { name: 'Fechar' }).scrollIntoViewIfNeeded();
  await expect(folha.getByRole('button', { name: 'Fechar' })).toBeInViewport();
});
