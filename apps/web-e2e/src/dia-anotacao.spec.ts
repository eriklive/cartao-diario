import { expect, test, type Page } from '@playwright/test';
import { AGORA, configurar, verificarAcessibilidade } from './apoio';
import { irPeloMenu } from './navegacao';

const DIA = './dia/2026-10-18';
const campo = (page: Page) => page.getByRole('textbox', { name: 'Anotação do dia' });

/** Com `__falharGravacao`, toda gravação na tabela `dias` falha (cota cheia). */
async function prepararFalha(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<typeof original>) {
      if ((globalThis as { __falharGravacao?: boolean }).__falharGravacao && this.name === 'dias') {
        throw new DOMException('Cheio', 'QuotaExceededError');
      }
      return original.apply(this, args);
    };
  });
}

test.beforeEach(async ({ page }) => {
  await configurar(page);
  await page.goto(DIA);
  await expect(campo(page)).toBeVisible();
});

test('anotação com rótulo, ajuda de privacidade e contador só a partir de 3.600 caracteres', async ({ page }) => {
  await expect(page.getByRole('heading', { name: /Anotação do dia/ })).toBeVisible();
  await expect(campo(page)).toHaveAttribute('placeholder', 'Como foi o seu dia? Escreva só se quiser.');
  await expect(campo(page)).toHaveAccessibleDescription(
    'Fica só neste celular. Não vai no PDF, a não ser que você escolha incluir em Exportar.',
  );

  await campo(page).fill('a'.repeat(3599));
  await expect(page.getByText(/de 4\.000 caracteres/)).toHaveCount(0);
  await campo(page).fill('a'.repeat(3820));
  await expect(page.getByText('3.820 de 4.000 caracteres')).toBeVisible();
  await expect(campo(page)).toHaveAccessibleDescription(/3\.820 de 4\.000 caracteres/);
  await verificarAcessibilidade(page);
});

test('digitar e recarregar sem tirar o foco mantém o último texto', async ({ page }) => {
  await campo(page).click();
  await campo(page).pressSequentially('Hoje usei o TIP');
  await expect(campo(page)).toBeFocused();
  await page.reload();
  await expect(campo(page)).toHaveValue('Hoje usei o TIP');
  await expect(page.getByText('Salvo neste celular')).toBeVisible();
});

test('digitar e esconder a página (visibilitychange) grava na hora', async ({ page, context }) => {
  await campo(page).click();
  await campo(page).fill('Trocou de app');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const outra = await context.newPage();
  await outra.clock.setFixedTime(AGORA);
  await outra.goto(DIA);
  await expect(campo(outra)).toHaveValue('Trocou de app');
});

test('digitar, fechar a página e abrir outra no mesmo contexto mantém o texto', async ({ page, context }) => {
  await campo(page).click();
  await campo(page).fill('Fechei no meio');
  await page.close({ runBeforeUnload: true });
  const outra = await context.newPage();
  await outra.clock.setFixedTime(AGORA);
  await outra.goto(DIA);
  await expect(campo(outra)).toHaveValue('Fechei no meio');
});

test('apagar tudo mostra "Anotação apagada." e Desfazer devolve o texto e o foco', async ({ page }) => {
  await campo(page).fill('Uma linha');
  await campo(page).fill('');
  const desfazer = page.getByRole('button', { name: 'Desfazer' });
  await expect(page.getByText('Anotação apagada.')).toBeVisible();
  await desfazer.click();
  await expect(campo(page)).toHaveValue('Uma linha');
  await expect(campo(page)).toBeFocused();
  await expect(page.getByText('Anotação apagada.')).toBeHidden();
});

test('dia só com anotação conta como preenchido na semana', async ({ page }) => {
  await campo(page).fill('Só escrevi');
  await campo(page).blur();
  await page.getByRole('link', { name: 'Voltar ao início' }).click();
  await page.waitForURL('**/hoje');
  await irPeloMenu(page, 'Semana');
  await expect(page.getByText('1 de 1 dia preenchido')).toBeVisible();
});

test('rodapé: contagem e "Salvo neste celular"; com foco na anotação, deixa de ser fixo', async ({ page }) => {
  const rodape = page.locator('.cd-rodape');
  await expect(rodape.getByText('Nada marcado', { exact: true })).toBeVisible();
  await expect(rodape.getByText('Salvo neste celular')).toBeVisible();
  await expect(rodape).toHaveCSS('position', 'fixed');
  await campo(page).focus();
  await expect(rodape).toHaveCSS('position', 'static');
  await campo(page).blur();
  await expect(rodape).toHaveCSS('position', 'fixed');

  await page.setViewportSize({ width: 412, height: 480 });
  await expect(rodape).toHaveCSS('position', 'static');
});

test.describe('gravação com falha', () => {
  test.beforeEach(async ({ page }) => {
    await prepararFalha(page);
    await page.reload();
    await expect(campo(page)).toBeVisible();
    await page.evaluate(() => ((globalThis as { __falharGravacao?: boolean }).__falharGravacao = true));
  });

  test('mostra "Não foi salvo", o aviso com Tentar de novo e Copiar, e nada some da tela', async ({ page }) => {
    await campo(page).fill('Não pode sumir');
    await campo(page).blur();

    await expect(page.locator('.cd-rodape').getByText('Não foi salvo')).toBeVisible();
    const alerta = page.getByRole('alert');
    await expect(alerta).toContainText('Não deu para salvar neste celular. O que você escreveu continua aqui.');
    await expect(alerta.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
    await expect(alerta.getByRole('button', { name: 'Copiar anotação' })).toBeVisible();
    await expect(campo(page)).toHaveValue('Não pode sumir');
    await verificarAcessibilidade(page);

    await page.evaluate(() => ((globalThis as { __falharGravacao?: boolean }).__falharGravacao = false));
    await alerta.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.locator('.cd-rodape').getByText('Salvo neste celular')).toBeVisible();
    await expect(page.getByText('Não deu para salvar neste celular.', { exact: false })).toBeHidden();
    await page.reload();
    await expect(campo(page)).toHaveValue('Não pode sumir');
  });

  test('sair com falha pendente pergunta "Sair sem salvar?"; Ficar fica, Sair sai', async ({ page }) => {
    await campo(page).fill('Texto');
    await campo(page).blur();
    await expect(page.locator('.cd-rodape').getByText('Não foi salvo')).toBeVisible();

    await page.getByRole('link', { name: 'Voltar ao início' }).click();
    const dialogo = page.getByRole('dialog', { name: 'Sair sem salvar?' });
    await expect(dialogo).toBeVisible();
    await expect(dialogo).toContainText('O que não foi salvo vai se perder. Se quiser, copie a anotação antes.');
    await dialogo.getByRole('button', { name: 'Ficar' }).click();
    await expect(dialogo).toBeHidden();
    await expect(page).toHaveURL(/\/dia\/2026-10-18$/);
    await expect(campo(page)).toHaveValue('Texto');

    await page.getByRole('link', { name: 'Voltar ao início' }).click();
    await dialogo.getByRole('button', { name: 'Sair' }).click();
    await page.waitForURL('**/hoje');
    await expect(page.getByText('Não deu para salvar neste celular.', { exact: false })).toBeHidden();
  });
});
