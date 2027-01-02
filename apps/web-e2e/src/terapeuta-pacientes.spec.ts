import { expect, test, type Page } from '@playwright/test';
import { verificarAcessibilidade } from './apoio';
import { arquivoDeBackup, idDe, paciente, perfil } from './backup-do-modo';
import { restaurarEmAparelhoNovo, tituloDe } from './terapeuta';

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
