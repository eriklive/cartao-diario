import { expect, test, type Page } from '@playwright/test';
import { configurar, verificarAcessibilidade } from './apoio';

/** Grava a marca que a migração deixa para quem já tinha registros antes da atualização. */
async function marcarAvisoPendente(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, falha) => {
      const req = indexedDB.open('cartao-diario');
      req.onsuccess = () => ok(req.result);
      req.onerror = () => falha(req.error);
    });
    const perfil = await new Promise<Record<string, unknown>>((ok) => {
      const req = db.transaction('perfil').objectStore('perfil').get('perfil');
      req.onsuccess = () => ok(req.result as Record<string, unknown>);
    });
    const tx = db.transaction('perfil', 'readwrite');
    tx.objectStore('perfil').put({ ...perfil, avisoNomesHabilidades: 'pendente' }, 'perfil');
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  });
  await page.reload();
}

const cartao = (page: Page) => page.getByRole('region', { name: 'Os nomes das habilidades mudaram' });

test.beforeEach(async ({ page }) => {
  await configurar(page);
});

test('quem instalou depois da atualização nunca vê o aviso', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeVisible();
  await expect(page.getByText('Os nomes das habilidades mudaram')).toHaveCount(0);
});

test('perfil pendente vê o aviso; o ✕ dispensa e ele não volta ao recarregar', async ({ page }) => {
  await marcarAvisoPendente(page);
  await expect(cartao(page)).toBeVisible();
  await expect(cartao(page)).toContainText(
    'Agora seguem o manual de DBT. DEAR e MAN viraram DEAR MAN, e chegaram 6 habilidades. Seus registros continuam os mesmos.',
  );
  await verificarAcessibilidade(page);

  await page.getByRole('button', { name: 'Dispensar aviso' }).click();
  await expect(cartao(page)).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeVisible();
  await expect(cartao(page)).toHaveCount(0);
});

test('"Ver o que mudou" abre a folha montada do catálogo, dispensa o aviso e "Entendi" devolve o foco a Hoje', async ({
  page,
}) => {
  await marcarAvisoPendente(page);
  await cartao(page).getByRole('button', { name: 'Ver o que mudou' }).click();
  const folha = page.getByRole('dialog', { name: 'O que mudou nas habilidades' });
  await expect(folha).toBeVisible();
  await expect(folha.getByRole('heading', { name: 'Nomes novos' })).toBeVisible();
  await expect(folha.getByRole('listitem').filter({ hasText: 'DEAR + MAN' })).toContainText('DEAR MAN');
  await expect(folha.getByText('Verificação dos fatos', { exact: false })).toBeVisible();
  for (const nova of [
    'Bondade amorosa',
    'Autovalidação',
    'Acumular emoções positivas',
    'STOP',
    'Prós e contras',
    'Voltar a mente',
  ]) {
    await expect(folha.getByRole('listitem').filter({ hasText: new RegExp(`^${nova}$`) })).toBeVisible();
  }
  await expect(folha.getByText('Caminho do Meio agora fica dentro de Efetividade Interpessoal.')).toBeVisible();
  await expect(folha.getByText('A busca acha as habilidades pelos nomes antigos também.')).toBeVisible();
  await verificarAcessibilidade(page);

  await folha.getByRole('button', { name: 'Entendi' }).click();
  await expect(folha).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(cartao(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeVisible();
  await expect(cartao(page)).toHaveCount(0);
});
