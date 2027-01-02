import { expect, test } from '@playwright/test';
import { configurar, verificarAcessibilidade } from './apoio';
import { PIN, desbloquear, digitar, tituloDe } from './terapeuta';
import { irPeloMenu } from './navegacao';

test('ativar o modo: Sobre, PIN e nome; Início com o nome e a tela Sobre o modo', async ({ page }) => {
  await configurar(page);
  await page.goto('./terapeuta/comecar?de=ajustes');
  await expect(tituloDe(page, 'Organize seus pacientes, só neste aparelho')).toBeFocused();
  await expect(page.getByRole('img', { name: 'Passo 1 de 3' })).toBeVisible();
  await verificarAcessibilidade(page);

  // "Agora não" volta à origem, sem criar nada.
  await page.getByRole('button', { name: 'Agora não' }).click();
  await page.waitForURL('**/ajustes');
  await page.goto('./terapeuta');
  await page.waitForURL('**/hoje');

  await page.goto('./terapeuta/comecar');
  await page.getByRole('button', { name: 'Continuar e criar PIN' }).click();
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Entendi').check();
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Criar PIN' }).click();
  await expect(tituloDe(page, 'PIN criado. Como quer ser chamado(a)?')).toBeFocused();
  await verificarAcessibilidade(page);
  await page.getByRole('textbox').fill('Fernanda');
  await page.getByRole('button', { name: 'Começar' }).click();
  await expect(tituloDe(page, 'Olá, Fernanda')).toBeVisible();

  await page.goto('./terapeuta/sobre');
  await desbloquear(page);
  await expect(page.getByRole('heading', { name: 'Como os dados são protegidos' })).toBeVisible();
  await verificarAcessibilidade(page);
});

test('terapeuta nova: das Boas-vindas ao "Ligar", e o app passa a abrir no modo', async ({ page }) => {
  await page.goto('./');
  await page.waitForURL('**/boas-vindas');
  await verificarAcessibilidade(page);
  await page.getByRole('link', { name: 'Sou terapeuta e acompanho pacientes' }).click();
  await page.getByRole('button', { name: 'Continuar e criar PIN' }).click();
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Entendi').check();
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Criar PIN' }).click();
  await page.getByRole('button', { name: 'Pular' }).click();

  await page.getByRole('link', { name: 'Cadastrar primeiro paciente' }).click();
  await page.getByLabel('Nome ou apelido').fill('Ana Paula');
  await page.getByRole('button', { name: 'Adicionar contato' }).click();
  await page.getByLabel('Telefone').fill('(11) 98765-4321');
  await page.getByRole('button', { name: 'Salvar paciente' }).click();
  await expect(tituloDe(page, 'Ana Paula')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ligar para Contato' })).toHaveAttribute('href', 'tel:11987654321');

  await page.goto('./');
  await page.waitForURL('**/terapeuta/desbloquear');
  await desbloquear(page);
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Ajustes' }).click();
  await expect(page.getByRole('link', { name: 'Começar meu diário pessoal' })).toBeVisible();
  await verificarAcessibilidade(page);
});

test('quem tem diário alterna entre os dois; o diário não muda', async ({ page }) => {
  await configurar(page);
  await irPeloMenu(page, 'Ajustes');
  await verificarAcessibilidade(page);
  await page.getByRole('link', { name: /Usar o app como terapeuta/ }).click();
  await page.getByRole('button', { name: 'Continuar e criar PIN' }).click();
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Entendi').check();
  await digitar(page, PIN);
  await page.getByRole('button', { name: 'Criar PIN' }).click();
  await page.getByRole('button', { name: 'Pular' }).click();

  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Definir' }).click();
  await page.getByRole('textbox', { name: 'Nome no Início' }).fill('Fernanda');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('button', { name: 'Alterar' })).toBeVisible();
  await verificarAcessibilidade(page);
  await page.getByRole('link', { name: 'Ir para meu diário' }).click();
  await expect(tituloDe(page, 'Olá, Ana')).toBeVisible();

  // Último modo: o diário.
  await page.goto('./');
  await page.waitForURL('**/hoje');
  await irPeloMenu(page, 'Ajustes');
  await page.getByRole('link', { name: 'Ir para o modo terapeuta' }).click();
  await page.waitForURL('**/terapeuta/desbloquear');
  await desbloquear(page);
  await expect(tituloDe(page, 'Olá, Fernanda')).toBeVisible();
  await page.goto('./');
  await page.waitForURL('**/terapeuta/desbloquear');
});

test('modo inativo: link direto vai para Hoje, sem mensagem; primeiro acesso igual', async ({ page }) => {
  await configurar(page);
  await page.goto('./terapeuta/pacientes');
  await page.waitForURL('**/hoje');
  await expect(tituloDe(page, 'Olá, Ana')).toBeVisible();
});
