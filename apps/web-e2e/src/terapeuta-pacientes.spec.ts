import { expect, test, type Page } from '@playwright/test';
import { verificarAcessibilidade } from './apoio';
import { arquivoDeBackup, idDe, paciente, perfil } from './backup-do-modo';
import { desbloquear, restaurarEmAparelhoNovo, tituloDe } from './terapeuta';

const HOJE = new Date('2026-10-18T12:00:00Z');

/** Aparelho com o modo já usado: dois ativos (com ficha aberta) e um encerrado. */
async function comPacientes(page: Page): Promise<void> {
  const documentos = [
    perfil(HOJE, { recentes: [idDe(2), idDe(1)] }),
    paciente(idDe(1), 'Ana Paula'),
    paciente(idDe(2), 'João'),
    paciente(idDe(3), 'Marina Rocha', { encerradoEm: '2026-10-02' }),
  ];
  await restaurarEmAparelhoNovo(page, await arquivoDeBackup(documentos, HOJE));
  await expect(tituloDe(page, 'Olá')).toBeVisible();
}

test('Início sem pacientes: primeiro uso', async ({ page }) => {
  await restaurarEmAparelhoNovo(page, await arquivoDeBackup([perfil(HOJE)], HOJE));
  await expect(page.getByText('Aqui você organiza as pessoas que acompanha')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sobre o modo terapeuta' })).toBeVisible();
  await verificarAcessibilidade(page);
});

test('Início com pacientes: os abertos recentemente, só ativos', async ({ page }) => {
  await comPacientes(page);
  await expect(page.getByRole('heading', { name: 'Abertos recentemente' })).toBeVisible();
  await expect(page.locator('main section li')).toHaveText([/João/, /Ana Paula/]);
  await verificarAcessibilidade(page);
});

test('lista: abas, busca sem acento, vazio e nada do nome na URL', async ({ page }) => {
  await comPacientes(page);
  await expect(page.getByRole('link', { name: /Pacientes 2 ativos/ })).toBeVisible();
  await page.getByRole('link', { name: /Pacientes 2 ativos/ }).click();
  await expect(tituloDe(page, 'Pacientes')).toBeVisible();
  await expect(page).toHaveTitle('Pacientes · Cartão Diário');
  await expect(page.getByRole('link', { name: 'Ativos, 2 pacientes' })).toHaveAttribute('aria-current', 'page');
  const itens = page.locator('main ul.cd-lista li');
  await expect(itens).toHaveText([/Ana Paula/, /João/]);
  await verificarAcessibilidade(page);

  const busca = page.getByRole('searchbox', { name: 'Buscar por nome' });
  await busca.fill('joao');
  await expect(itens).toHaveText([/João/]);
  await expect(page.getByText('1 paciente encontrado')).toBeAttached();

  await busca.fill('marina');
  await expect(page.getByText('Nenhum paciente ativo com “marina”.')).toBeVisible();
  await verificarAcessibilidade(page);
  expect(page.url()).not.toContain('marina');
  await page.getByRole('link', { name: 'Procurar em Encerrados' }).click();
  await page.waitForURL('**/terapeuta/pacientes?aba=encerrados');
  await expect(itens).toHaveText([/Marina Rocha.*encerrado em 02\/10\/2026/]);

  // Bloquear esquece a busca.
  await page.getByRole('button', { name: 'Bloquear agora' }).click();
  await desbloquear(page);
  await expect(page.getByRole('searchbox')).toHaveValue('');
});

test('lista vazia explica o que é', async ({ page }) => {
  await restaurarEmAparelhoNovo(page, await arquivoDeBackup([perfil(HOJE)], HOJE));
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Pacientes' }).click();
  await expect(page.getByText('Aqui você organiza as pessoas que acompanha')).toBeVisible();
  await verificarAcessibilidade(page);
});
