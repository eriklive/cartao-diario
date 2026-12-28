import { expect, test, type Locator, type Page } from '@playwright/test';
import { configurar, semear, verificarAcessibilidade } from './apoio';
import { irPeloMenu } from './navegacao';

const menu = (page: Page) => page.getByRole('button', { name: 'Abrir menu' });
const saudacao = (page: Page) => page.getByRole('heading', { level: 1 });
const novoRegistro = (page: Page) => page.getByRole('button', { name: 'Novo registro' });
const cvv = (page: Page) => page.getByRole('link', { name: 'Precisa de apoio agora? CVV 188' });
const destaque = (page: Page) => page.locator('cd-apoio-destaque');
const tituloAvisos = (page: Page) => page.getByRole('heading', { level: 2, name: 'Avisos' });

interface Caixa {
  x: number;
  y: number;
  width: number;
  height: number;
}

async function caixa(l: Locator): Promise<Caixa> {
  const c = await l.boundingBox();
  if (!c) throw new Error(`sem caixa: ${l}`);
  return c;
}

/** Caixas na página (não na janela), para comparar mesmo depois de rolar. */
async function caixaNaPagina(l: Locator): Promise<Caixa> {
  return l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height };
  });
}

const sobrepoe = (a: Caixa, b: Caixa) =>
  a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

/** Grava a marca que a migração deixa para quem já tinha registros antes da atualização. */
async function marcarAvisoNomesPendente(page: Page): Promise<void> {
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

/** Nome acessível (rótulo ou texto) do elemento com foco. */
const focado = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return (el?.getAttribute('aria-label') ?? el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await configurar(page, ['Gastar demais']);
});

test('sem apoio e sem avisos: só menu, "Olá, Ana", "Novo registro" e o CVV, sem espiada', async ({ page }) => {
  await expect(saudacao(page)).toHaveText('Olá, Ana');
  await expect(menu(page)).toBeVisible();
  await expect(novoRegistro(page)).toBeVisible();
  await expect(cvv(page)).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0);
  await expect(page.getByText('Domingo, 18 de outubro')).toHaveCount(0);
  for (const sumiu of ['Registro de hoje', 'Semana de', 'Ver histórico', 'Fechar a semana', 'Preencher o dia']) {
    await expect(page.getByText(sumiu)).toHaveCount(0);
  }
  await expect(page.getByRole('link', { name: /Guia de habilidades/ })).toHaveCount(0);
  await expect(page.locator('.espiada')).toHaveCount(0);
  // Sem seção abaixo, a primeira tela ocupa a janela toda e a página não rola.
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
  await verificarAcessibilidade(page);
});

test('360 × 740: "Novo registro" é o maior controle, tem 48 px ou mais e fica na metade de baixo', async ({ page }) => {
  const botao = await caixa(novoRegistro(page));
  expect(botao.height).toBeGreaterThanOrEqual(48);
  expect(botao.y + botao.height / 2).toBeGreaterThan(740 / 2);
  expect(botao.y + botao.height).toBeLessThanOrEqual(740);
  const area = botao.width * botao.height;
  for (const outro of [menu(page), cvv(page)]) {
    const c = await caixa(outro);
    expect(c.width * c.height).toBeLessThan(area);
  }
  // A saudação não invade o canto do menu.
  const h1 = await caixa(saudacao(page));
  expect(sobrepoe(h1, await caixa(menu(page)))).toBe(false);
  expect(h1.x + h1.width).toBeLessThanOrEqual(360 - 20 - 56 + 1);
});

test('com aviso: "Avisos" e o chevron espiam na borda de baixo e os avisos ficam abaixo da dobra, nomes → backup', async ({
  page,
}) => {
  await semear(page, { registros: [{ data: '2026-10-17', nome: 'Me ferir', intensidade: 1, seguiu: false }] });
  await marcarAvisoNomesPendente(page);

  const titulo = await caixa(tituloAvisos(page));
  expect(titulo.y).toBeGreaterThan(740 - 56);
  expect(titulo.y).toBeLessThan(740);
  const chevron = page.locator('.espiada__chevron');
  await expect(chevron).toHaveAttribute('aria-hidden', 'true');
  expect((await caixa(chevron)).y).toBeLessThan(740);
  expect(await chevron.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');

  const nomes = page.getByRole('region', { name: 'Os nomes das habilidades mudaram' });
  const backup = page.getByRole('region', { name: 'Faça um backup' });
  await expect(nomes).not.toBeInViewport();
  await expect(backup).not.toBeInViewport();
  const botao = await caixaNaPagina(novoRegistro(page));
  const yNomes = (await caixaNaPagina(nomes)).y;
  const yBackup = (await caixaNaPagina(backup)).y;
  expect(yNomes).toBeGreaterThan(botao.y);
  expect(yBackup).toBeGreaterThan(yNomes);
  await verificarAcessibilidade(page);

  // Dispensar um aviso devolve o foco à saudação; a seção fica enquanto houver outro.
  await nomes.getByRole('button', { name: 'Dispensar aviso' }).click();
  await expect(nomes).toHaveCount(0);
  await expect(saudacao(page)).toBeFocused();
  await expect(tituloAvisos(page)).toBeVisible();
});

test('com o apoio em destaque: ele aparece acima de "Novo registro" na primeira tela, e o CVV do pé some', async ({
  page,
}) => {
  await semear(page, { registros: [{ data: '2026-10-18', nome: 'Me matar', intensidade: 4, seguiu: false }] });
  await expect(destaque(page)).toBeVisible();
  await expect(destaque(page)).toContainText('Você não precisa passar por isso sozinho(a).');
  await expect(cvv(page)).toHaveCount(0);
  await expect(page.getByRole('link', { name: /188/ })).toHaveCount(1);

  const d = await caixa(destaque(page));
  const botao = await caixa(novoRegistro(page));
  expect(d.y + d.height).toBeLessThanOrEqual(botao.y);
  expect(botao.y + botao.height).toBeLessThanOrEqual(740);
  await expect(destaque(page)).toBeInViewport({ ratio: 1 });
  await verificarAcessibilidade(page);
});

test('a home aberta antes da meia-noite: "Novo registro" tocado depois abre o dia do toque', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-18T23:58:00-03:00'));
  await page.goto('./hoje');
  await expect(saudacao(page)).toHaveText('Olá, Ana');
  await page.clock.setFixedTime(new Date('2026-10-19T00:01:00-03:00'));
  await novoRegistro(page).click();
  await expect(page).toHaveURL(/\/dia\/2026-10-19$/);
  await expect(page.getByRole('heading', { name: 'Como foi hoje?' })).toBeVisible();
  await expect(page.getByText('Esse dia ainda não chegou.', { exact: false })).toHaveCount(0);
});

test('teclado: menu → (apoio) → Novo registro → CVV → avisos', async ({ page }) => {
  await semear(page, { registros: [{ data: '2026-10-17', nome: 'Me ferir', intensidade: 1, seguiu: false }] });
  await expect(tituloAvisos(page)).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const ordem: string[] = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    ordem.push(await focado(page));
  }
  expect(ordem).toEqual(['Abrir menu', 'Novo registro', 'Precisa de apoio agora? CVV 188', 'Fazer backup agora']);

  // Com o destaque, os botões dele vêm antes de "Novo registro" e não há CVV no pé.
  await semear(page, { registros: [{ data: '2026-10-18', nome: 'Me matar', intensidade: 4, seguiu: false }] });
  await expect(destaque(page)).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const comApoio: string[] = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    comApoio.push(await focado(page));
  }
  expect(comApoio).toEqual(['Abrir menu', 'Ligar para o 188', 'Novo registro', 'Fazer backup agora']);

  // Enter no "Novo registro" abre o dia.
  await novoRegistro(page).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/dia\/2026-10-18$/);
});

/** Menu, saudação, botão, CVV e "Avisos" sem sobreposição; nada sai pela lateral; botão e 188 alcançáveis rolando. */
async function verificarSemSobreposicao(page: Page): Promise<void> {
  await expect(tituloAvisos(page)).toBeAttached();
  const elementos = [menu(page), saudacao(page), novoRegistro(page), cvv(page), tituloAvisos(page)];
  const caixas = await Promise.all(elementos.map(caixaNaPagina));
  const pares = caixas.flatMap((a, i) =>
    caixas.slice(i + 1).map((b, k) => ({ par: `${i} × ${i + 1 + k}`, sobrepoe: sobrepoe(a, b) })),
  );
  expect(pares.filter((p) => p.sobrepoe)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await novoRegistro(page).scrollIntoViewIfNeeded();
  await expect(novoRegistro(page)).toBeInViewport({ ratio: 1 });
  await cvv(page).scrollIntoViewIfNeeded();
  await expect(cvv(page)).toBeInViewport({ ratio: 1 });
}

test('320 px com fonte a 200%: nada se sobrepõe e dá para chegar a "Novo registro" e ao 188 rolando', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await semear(page, { registros: [{ data: '2026-10-17', nome: 'Me ferir', intensidade: 1, seguiu: false }] });
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await expect(page.locator('html')).toHaveCSS('font-size', '32px');
  await verificarSemSobreposicao(page);
});

test('celular deitado (740 × 360): nada se sobrepõe e "Novo registro" ainda cabe na primeira tela', async ({
  page,
}) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await semear(page, { registros: [{ data: '2026-10-17', nome: 'Me ferir', intensidade: 1, seguiu: false }] });
  await verificarSemSobreposicao(page);
  // RN5: com a janela baixa, o botão ainda cabe na primeira tela.
  await page.evaluate(() => scrollTo(0, 0));
  await expect(novoRegistro(page)).toBeInViewport({ ratio: 1 });
});

test('o nome trocado em Ajustes aparece na saudação ao voltar pelo menu, sem recarregar', async ({ page }) => {
  await irPeloMenu(page, 'Ajustes');
  await page.getByRole('button', { name: 'Alterar' }).first().click();
  await page.getByLabel('Como quer ser chamado(a)').fill('Bia');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await irPeloMenu(page, 'Início');
  await expect(saudacao(page)).toHaveText('Olá, Bia');
  await expect(saudacao(page)).toBeFocused();
});

test('nada some (RN16): Semana, Histórico e Guia pelo menu, "Concluir" no dia e CVV no pé', async ({ page }) => {
  await expect(cvv(page)).toBeVisible();
  await irPeloMenu(page, 'Semana');
  await expect(page.getByRole('heading', { level: 1, name: 'Fechar a semana' })).toBeVisible();
  await irPeloMenu(page, 'Histórico');
  await expect(page.getByRole('heading', { level: 1, name: 'Histórico' })).toBeVisible();
  await irPeloMenu(page, 'Guia de habilidades');
  await expect(page.getByRole('heading', { level: 1, name: 'Guia de habilidades' })).toBeVisible();
  await irPeloMenu(page, 'Início');
  await novoRegistro(page).click();
  await expect(page.getByRole('button', { name: 'Concluir' })).toBeVisible();
});
