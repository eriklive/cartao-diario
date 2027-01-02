import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { configurar, verificarAcessibilidade } from './apoio';
import { irPeloMenu } from './navegacao';
import { PIN, digitar, tituloDe } from './terapeuta';

const SEGREDOS = ['Zuleica', 'Quaresma', '91234-5678', '912345678', 'Observacaosigilosa', 'Gertrudes'];

/** Cria o modo a partir de um diário em uso, define o nome e cadastra um paciente com dados conhecidos. */
async function comDadosNoModo(page: Page): Promise<void> {
  await configurar(page);
  await page.goto('./terapeuta/comecar?de=ajustes');
  await page.getByRole('button', { name: 'Continuar e criar PIN' }).click();
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Entendi').check();
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Criar PIN' }).click();
  await page.getByRole('textbox').fill('Gertrudes');
  await page.getByRole('button', { name: 'Começar' }).click();
  await page.getByRole('link', { name: 'Cadastrar primeiro paciente' }).click();
  await page.getByLabel('Nome ou apelido').fill('Zuleica Quaresma');
  await page.getByLabel('Observação (opcional)').fill('Observacaosigilosa');
  await page.getByRole('button', { name: 'Adicionar contato' }).click();
  await page.getByLabel('Telefone').fill('(11) 91234-5678');
  await page.getByRole('button', { name: 'Salvar paciente' }).click();
  await expect(tituloDe(page, 'Zuleica Quaresma')).toBeVisible();
}

/** Tudo o que a origem guarda em aberto: todos os bancos IndexedDB e o Web Storage, como texto. */
async function tudoOQueEstaGuardado(page: Page): Promise<{ bancos: string[]; texto: string }> {
  return page.evaluate(async () => {
    const pedir = <T>(req: IDBRequest<T>) =>
      new Promise<T>((ok, falha) => {
        req.onsuccess = () => ok(req.result);
        req.onerror = () => falha(req.error);
      });
    const comoTexto = (valor: unknown): string => {
      if (valor instanceof ArrayBuffer || ArrayBuffer.isView(valor)) {
        return new TextDecoder().decode(valor as ArrayBuffer);
      }
      if (valor && typeof valor === 'object') {
        return Object.entries(valor)
          .map(([chave, v]) => `${chave}:${comoTexto(v)}`)
          .join(';');
      }
      return String(valor);
    };
    const bancos: string[] = [];
    const partes: string[] = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })];
    for (const { name } of await indexedDB.databases()) {
      if (!name) continue;
      bancos.push(name);
      const db = await pedir(indexedDB.open(name));
      for (const loja of Array.from(db.objectStoreNames)) {
        const store = db.transaction(loja).objectStore(loja);
        const [chaves, valores] = await Promise.all([pedir(store.getAllKeys()), pedir(store.getAll())]);
        partes.push(comoTexto(chaves), comoTexto(valores));
      }
      db.close();
    }
    return { bancos, texto: partes.join('\n') };
  });
}

test('nada do modo fica legível no aparelho nem vai no backup do diário', async ({ page }) => {
  await comDadosNoModo(page);
  const guardado = await tudoOQueEstaGuardado(page);
  expect(guardado.bancos.sort()).toEqual(['cartao-diario', 'cartao-diario-terapeuta']);
  // A leitura enxerga o que está em aberto: o nome do diário aparece.
  expect(guardado.texto).toContain('nome:Ana');
  for (const segredo of SEGREDOS) expect(guardado.texto).not.toContain(segredo);

  await page.goto('./ajustes');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Fazer backup' }).click(),
  ]);
  const backup = await readFile(await download.path(), 'utf8');
  expect(backup).toContain('"Ana"');
  for (const segredo of SEGREDOS) expect(backup).not.toContain(segredo);
});

test('desativar o modo apaga o banco dele e o diário continua', async ({ page }) => {
  await comDadosNoModo(page);
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Ajustes' }).click();
  await verificarAcessibilidade(page);
  await page.getByRole('link', { name: 'Desativar modo terapeuta' }).click();
  await expect(tituloDe(page, 'Confirme com o PIN')).toBeVisible();
  await verificarAcessibilidade(page);
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Continuar' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Desativar o modo terapeuta?' });
  await expect(dialogo.getByText('os dados de 1 paciente', { exact: false })).toBeVisible();
  await expect(dialogo.getByRole('link', { name: 'Fazer backup antes' })).toBeVisible();
  await verificarAcessibilidade(page);
  await dialogo.getByRole('button', { name: 'Desativar e apagar' }).click();

  await expect(tituloDe(page, 'Olá, Ana')).toBeVisible();
  expect((await tudoOQueEstaGuardado(page)).bancos).toEqual(['cartao-diario']);
  await irPeloMenu(page, 'Ajustes');
  await expect(page.getByRole('link', { name: /Usar o app como terapeuta/ })).toBeVisible();
});
