import { expect, test } from '@playwright/test';
import { configurar, semear, verificarAcessibilidade } from './apoio';

test.beforeEach(async ({ page }) => {
  await configurar(page, ['Gastar demais']);
});

test('dia de 10 dias atrás abre em leitura, sem rodapé nem controles de edição, com o CVV no fim', async ({ page }) => {
  await semear(page, {
    registros: [
      { data: '2026-10-08', nome: 'Me matar', intensidade: 4, seguiu: false },
      { data: '2026-10-08', nome: 'Me ferir', intensidade: 2, seguiu: true },
      { data: '2026-10-08', nome: 'Gastar demais', intensidade: null, seguiu: null },
    ],
    dias: [
      {
        data: '2026-10-08',
        usoHabilidade: 5,
        habilidades: ['tolerancia.tip'],
        anotacao: 'Primeira linha.\nSegunda linha.',
      },
    ],
  });
  await page.goto('./dia/2026-10-08');

  await expect(page.getByRole('heading', { level: 1, name: 'Quinta, 8 de outubro' })).toBeVisible();
  await expect(page.getByText('Só para leitura. Dava para editar até 14 out.')).toBeVisible();
  await expect(page.getByText('Me matar · agiu: Não')).toBeVisible();
  await expect(page.getByText('Me ferir · agiu: Sim')).toBeVisible();
  await expect(page.getByText('Gastar demais · sem nota')).toBeVisible();
  await expect(page.getByText('Os demais contam como 0.')).toBeVisible();
  // O destaque do CVV fica logo abaixo de "Me matar".
  const destaque = page.locator('cd-apoio-destaque');
  await expect(destaque).toBeVisible();
  const linhaMeMatar = await page.getByText('Me matar · agiu: Não').boundingBox();
  const caixaDestaque = await destaque.boundingBox();
  expect(caixaDestaque?.y ?? 0).toBeGreaterThan(linhaMeMatar?.y ?? Infinity);
  await expect(page.getByText('Tentei, usei, ajudaram')).toBeVisible();
  await expect(page.getByText('Primeira linha.')).toBeVisible();
  await expect(page.getByRole('link', { name: /CVV 188/ })).toBeVisible();

  await expect(page.getByRole('button', { name: 'Concluir' })).toHaveCount(0);
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^(Marcar|Desmarcar) / })).toHaveCount(0);
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.getByText('Salvo neste celular')).toHaveCount(0);
  await verificarAcessibilidade(page);
});

test('dia antigo sem nada diz "Sem registro neste dia."; ‹ vai até o começo e › volta à edição ao chegar na janela', async ({
  page,
}) => {
  await semear(page, { registros: [{ data: '2026-10-09', nome: 'Me ferir', intensidade: 1, seguiu: false }] });
  await page.goto('./dia/2026-10-10');
  const seletor = page.getByRole('group', { name: 'Escolher o dia' });
  await expect(page.getByText('Sem registro neste dia.')).toBeVisible();
  await seletor.getByRole('button', { name: 'Dia anterior' }).click();
  await expect(page).toHaveURL(/\/dia\/2026-10-09$/);
  await expect(page.getByText('Me ferir · agiu: Não')).toBeVisible();
  await expect(seletor.getByRole('button', { name: 'Dia anterior' })).toBeDisabled();

  for (let i = 0; i < 3; i++) await seletor.getByRole('button', { name: 'Próximo dia' }).click();
  await expect(page).toHaveURL(/\/dia\/2026-10-12$/);
  await expect(page.getByText('Você está editando um dia anterior.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Concluir' })).toBeVisible();
  await verificarAcessibilidade(page);
});

test('com o app recém-aberto pela URL: futura e inválida abrem Hoje com aviso; antes do começo, o Histórico', async ({
  page,
}) => {
  for (const data of ['2026-10-19']) {
    await page.goto(`./dia/${data}`);
    await expect(page).toHaveURL(/\/hoje$/);
    await expect(page.getByText('Esse dia ainda não chegou. Abrimos hoje.')).toBeVisible();
  }
  for (const data of ['ontem', '2026-13-40', 'abc', '2026-02-30']) {
    await page.goto(`./dia/${data}`);
    await expect(page).toHaveURL(/\/hoje$/);
    await expect(page.getByText('Não encontramos esse dia. Abrimos hoje.')).toBeVisible();
  }
  // O começo do diário é hoje (18 out), conhecido só depois da carga: 1 out fica antes dele.
  await page.goto('./dia/2026-10-01');
  await expect(page).toHaveURL(/\/historico$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Histórico' })).toBeVisible();
  await expect(page.getByText('Seu diário começa em 18 out. Abrimos o histórico.')).toBeVisible();
  await verificarAcessibilidade(page);
});

test('dia antigo válido abre em leitura, sem aviso de desvio', async ({ page }) => {
  await semear(page, { registros: [{ data: '2026-10-02', nome: 'Me ferir', intensidade: 1, seguiu: false }] });
  await page.goto('./dia/2026-10-05');
  await expect(page.getByRole('heading', { level: 1, name: 'Segunda, 5 de outubro' })).toBeVisible();
  await expect(page.getByText(/Abrimos (hoje|o histórico)\./)).toHaveCount(0);
});

test('a virada do dia tira o último dia da janela: o texto digitado é salvo e a página passa a leitura', async ({
  page,
}) => {
  await page.goto('./dia/2026-10-12');
  await page.getByRole('button', { name: 'Marcar Me ferir', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Desmarcar Me ferir', exact: true })).toBeVisible();
  const campo = page.getByRole('textbox', { name: 'Anotação do dia' });
  await campo.click();
  await campo.pressSequentially('Escrevi antes da meia-noite.');

  // Meia-noite e um minuto de segunda: 12 out passa a ter 7 dias. O relógio do app relê a hora ao voltar à aba.
  await page.clock.setFixedTime(new Date('2026-10-19T00:01:00-03:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  await expect(page.getByText('Este dia saiu do período de edição. O que você escreveu foi salvo.')).toBeVisible();
  await expect(page.getByText('Só para leitura. Dava para editar até 18 out.')).toBeVisible();
  await expect(page.getByText('Escrevi antes da meia-noite.')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByText('Me ferir · sem nota')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Escrevi antes da meia-noite.')).toBeVisible();
  await expect(page.getByText('Só para leitura.', { exact: false })).toBeVisible();
});

test('às 23h55 com a página de hoje aberta, passar da meia-noite continua gravando na data da rota', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-10-18T23:55:00-03:00'));
  await page.goto('./dia/2026-10-18');
  const campo = page.getByRole('textbox', { name: 'Anotação do dia' });
  await campo.click();
  await page.clock.setFixedTime(new Date('2026-10-19T00:02:00-03:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText('Domingo, 18 out · ontem')).toBeVisible();
  await campo.pressSequentially('Passou da meia-noite.');
  await campo.blur();
  await expect(page.getByText('Salvo neste celular')).toBeVisible();

  await page.goto('./dia/2026-10-18');
  await expect(campo).toHaveValue('Passou da meia-noite.');
  await page.goto('./dia/2026-10-19');
  await expect(page.getByRole('textbox', { name: 'Anotação do dia' })).toHaveValue('');
});
