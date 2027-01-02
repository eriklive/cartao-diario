import { expect, test, type Page } from '@playwright/test';
import { verificarAcessibilidade } from './apoio';
import { arquivoDeBackup, idDe, paciente, perfil } from './backup-do-modo';
import { criarModo, desbloquear, restaurarEmAparelhoNovo, tituloDe } from './terapeuta';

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

test('cadastro: erros com foco, descartar e salvar com contato', async ({ page }) => {
  await criarModo(page);
  await page.getByRole('link', { name: 'Cadastrar primeiro paciente' }).click();
  await expect(tituloDe(page, 'Novo paciente')).toBeVisible();
  await expect(page).toHaveTitle('Novo paciente · Cartão Diário');

  await page.getByRole('button', { name: 'Salvar paciente' }).click();
  await expect(page.getByLabel('Nome ou apelido')).toBeFocused();
  await expect(page.getByText('Escreva um nome ou apelido.')).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar contato' }).click();
  await page.getByLabel('Telefone').fill('1234567');
  await page.getByRole('button', { name: 'Salvar paciente' }).click();
  await expect(page.getByText('Confira o telefone', { exact: false })).toBeVisible();
  await verificarAcessibilidade(page);

  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(page.getByRole('dialog', { name: 'Descartar este cadastro?' })).toBeVisible();
  await verificarAcessibilidade(page);
  await page.getByRole('button', { name: 'Descartar' }).click();
  await expect(tituloDe(page, 'Olá')).toBeVisible();

  await page.getByRole('link', { name: 'Cadastrar primeiro paciente' }).click();
  await expect(page.getByLabel('Nome ou apelido')).toHaveValue('');
  await page.getByLabel('Nome ou apelido').fill('Ana Paula');
  await page.getByRole('button', { name: 'Adicionar contato' }).click();
  await page.getByRole('group', { name: 'Contato 1' }).getByLabel('Nome').fill('Regina');
  await page.getByLabel('Telefone').fill('(11) 98765-4321');
  await page.getByRole('button', { name: 'Salvar paciente' }).click();
  await expect(page.getByText('Ficha de Ana Paula criada.')).toBeVisible();
  await expect(tituloDe(page, 'Ana Paula')).toBeVisible();
});

test('cadastro: o que foi digitado volta depois de bloquear', async ({ page }) => {
  await criarModo(page);
  await page.getByRole('link', { name: 'Cadastrar primeiro paciente' }).click();
  await page.getByLabel('Nome ou apelido').fill('Bia');
  await page.getByLabel('Observação (opcional)').fill('Prefere manhã.');
  await page.reload();
  await desbloquear(page);
  await expect(page.getByLabel('Nome ou apelido')).toHaveValue('Bia');
  await expect(page.getByLabel('Observação (opcional)')).toHaveValue('Prefere manhã.');
});

test('ficha: contato e Ligar sem rolar, apoio, menu e nada do nome na URL', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const contatos = [{ id: idDe(9), nome: 'Regina', relacao: 'mãe', telefone: '(11) 98765-4321' }];
  const documentos = [perfil(HOJE), paciente(idDe(1), 'Ana Paula', { contatos, inicioEm: '2026-03-10' })];
  await restaurarEmAparelhoNovo(page, await arquivoDeBackup(documentos, HOJE));
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: 'Ana Paula' }).click();

  await expect(tituloDe(page, 'Ana Paula')).toBeVisible();
  await expect(page.getByText('Em acompanhamento desde 03/2026')).toBeVisible();
  const ligar = page.getByRole('link', { name: 'Ligar para Regina, mãe' });
  await expect(ligar).toBeInViewport({ ratio: 1 });
  await expect(ligar).toHaveAttribute('href', 'tel:11987654321');
  await expect(page.getByRole('link', { name: /CVV 188/ })).toHaveAttribute('href', 'tel:188');
  await expect(page.getByRole('link', { name: /SAMU 192/ })).toHaveAttribute('href', 'tel:192');
  await expect(page).toHaveTitle('Ficha · Cartão Diário');
  expect(page.url()).not.toMatch(/ana|paula/i);
  await verificarAcessibilidade(page);

  await page.getByRole('button', { name: 'Mais ações' }).click();
  const folha = page.getByRole('dialog', { name: 'Mais ações' });
  await expect(folha.getByRole('button')).toHaveText([
    /Bloquear agora/,
    /Editar ficha/,
    /Encerrar acompanhamento/,
    /Cancelar/,
  ]);
  await verificarAcessibilidade(page);
  await folha.getByRole('button', { name: 'Bloquear agora' }).click();
  await desbloquear(page);
  await expect(tituloDe(page, 'Ana Paula')).toBeVisible();

  await page.goto('./terapeuta/pacientes/00000000-0000-4000-8000-000000000404');
  await desbloquear(page);
  await expect(page.getByText('Esta ficha não está mais neste aparelho.')).toBeVisible();
  await page.getByRole('link', { name: 'Ver pacientes' }).click();
  await expect(tituloDe(page, 'Pacientes')).toBeVisible();
});

test('editar: salva sozinho, sobrevive a recarregar e pergunta sobre telefone incompleto', async ({ page }) => {
  await restaurarEmAparelhoNovo(page, await arquivoDeBackup([perfil(HOJE), paciente(idDe(1), 'Ana')], HOJE));
  await page.goto(`./terapeuta/pacientes/${idDe(1)}`);
  await desbloquear(page);
  await page.getByRole('link', { name: 'Adicionar contato' }).click();
  await expect(page).toHaveTitle('Editar ficha · Cartão Diário');
  await expect(page.getByRole('group', { name: 'Contato 1' }).getByLabel('Nome')).toBeFocused();

  await page.getByLabel('Observação (opcional)').fill('Prefere manhã.');
  await expect(page.getByRole('status').filter({ hasText: 'Salvo' })).toBeVisible();
  await verificarAcessibilidade(page);
  await page.reload();
  await desbloquear(page);
  await expect(page.getByLabel('Observação (opcional)')).toHaveValue('Prefere manhã.');

  await page.getByRole('button', { name: 'Adicionar contato' }).click();
  await page.getByRole('group', { name: 'Contato 1' }).getByLabel('Nome').fill('Regina');
  await page.getByLabel('Telefone').fill('123');
  await page.getByRole('button', { name: 'Pronto' }).click();
  const dialogo = page.getByRole('dialog', { name: 'O telefone de Regina está incompleto' });
  await expect(dialogo).toBeVisible();
  await verificarAcessibilidade(page);
  await dialogo.getByRole('button', { name: 'Sair sem esse contato' }).click();
  await expect(tituloDe(page, 'Ana')).toBeVisible();
  await expect(page.getByText('Prefere manhã.')).toBeVisible();
  await expect(page.getByText('Nenhum contato de emergência ainda.')).toBeVisible();
});

test('encerrar, desfazer, reativar e apagar de vez', async ({ page }) => {
  await restaurarEmAparelhoNovo(page, await arquivoDeBackup([perfil(HOJE), paciente(idDe(1), 'João')], HOJE));
  await page.goto(`./terapeuta/pacientes/${idDe(1)}`);
  await desbloquear(page);

  const acao = async (nome: string) => {
    await page.getByRole('button', { name: 'Mais ações' }).click();
    await page.getByRole('dialog', { name: 'Mais ações' }).getByRole('button', { name: nome }).click();
  };
  const encerrar = async () => {
    await acao('Encerrar acompanhamento');
    const dialogo = page.getByRole('dialog', { name: 'Encerrar o acompanhamento de João?' });
    await expect(dialogo).toBeVisible();
    await verificarAcessibilidade(page);
    await dialogo.getByRole('button', { name: 'Encerrar' }).click();
  };
  const encerrada = page.getByText('Acompanhamento encerrado em', { exact: false });

  await encerrar();
  await expect(encerrada).toBeVisible();
  await expect(tituloDe(page, 'João')).toBeFocused();
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(encerrada).toBeHidden();

  await encerrar();
  await page.getByRole('button', { name: 'Reativar acompanhamento' }).click();
  await expect(page.getByText('João voltou para Ativos.')).toBeVisible();
  await expect(encerrada).toBeHidden();

  await encerrar();
  await verificarAcessibilidade(page);
  await acao('Apagar de vez');
  const apagar = page.getByRole('dialog', { name: 'Apagar João de vez?' });
  const nome = apagar.getByRole('textbox');
  await expect(nome).toBeFocused();
  await nome.fill('Joana');
  await apagar.getByRole('button', { name: 'Apagar de vez' }).click();
  await expect(apagar.getByText('O nome não confere. Digite João, como está na ficha.')).toBeVisible();
  await verificarAcessibilidade(page);
  await nome.fill('joao');
  await apagar.getByRole('button', { name: 'Apagar de vez' }).click();
  await expect(page.getByText('João foi apagado(a) deste aparelho.')).toBeVisible();
  await expect(tituloDe(page, 'Pacientes')).toBeFocused();
  await expect(page.getByRole('link', { name: 'Encerrados, 0 pacientes' })).toHaveAttribute('aria-current', 'page');
});
