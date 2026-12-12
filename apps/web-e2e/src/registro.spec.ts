import { expect, test, type Page } from '@playwright/test';
import { configurar, marcarNoDia, responder, verificarAcessibilidade } from './apoio';

/** Contraste WCAG entre duas cores (`#rrggbb` ou `rgb(...)`). */
const rgb = (c: string) =>
  c.startsWith('#') ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : (c.match(/\d+/g) ?? []).map(Number);
const lum = (c: string) => {
  const [r, g, b] = rgb(c)
    .map((v) => v / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

test.beforeEach(async ({ page }) => {
  await configurar(page, ['Gastar demais']);
});

/** Grupo "Impulso" de uma linha aberta. */
const impulso = (page: Page, nome: string) => page.getByRole('group', { name: `Impulso de ${nome}, de 0 a 5` });
const agiu = (page: Page, nome: string) => page.getByRole('group', { name: `Você agiu no impulso de ${nome}?` });
const nota = (page: Page, nome: string, v: number) =>
  impulso(page, nome).getByRole('button', { name: String(v), exact: true });

test('responde impulso e "agiu?" na própria linha, sem sair da página, e continua ao recarregar', async ({ page }) => {
  await page.getByRole('link', { name: 'Preencher o dia' }).click();
  await expect(page).toHaveURL(/\/dia\/2026-10-18$/);
  await expect(page.getByRole('heading', { name: 'Como foi hoje?' })).toBeVisible();
  await expect(page.getByText('Marque o que aconteceu. O que ficar desmarcado conta como 0.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Editar/ })).toHaveCount(0);
  await verificarAcessibilidade(page);

  const marcar = page.getByRole('button', { name: 'Marcar Me ferir' });
  await marcar.click();
  const desmarcar = page.getByRole('button', { name: 'Desmarcar Me ferir' });
  await expect(desmarcar).toHaveAttribute('aria-pressed', 'true');
  await expect(desmarcar).toBeFocused();
  await expect(page).toHaveURL(/\/dia\/2026-10-18$/);
  await expect(page.locator('[aria-live="polite"]').filter({ hasText: 'Me ferir marcado.' })).toHaveText(
    'Me ferir marcado. Escolha a nota do impulso.',
  );
  await expect(impulso(page, 'Me ferir')).toBeVisible();
  await expect(agiu(page, 'Me ferir')).toBeHidden();
  await expect(page.getByText('Falta a nota do impulso. Pode completar depois.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Concluir' })).toBeEnabled();

  await nota(page, 'Me ferir', 3).click();
  await expect(nota(page, 'Me ferir', 3)).toHaveAttribute('aria-pressed', 'true');
  await expect(agiu(page, 'Me ferir')).toBeVisible();
  for (const b of await agiu(page, 'Me ferir').getByRole('button').all()) {
    await expect(b).toHaveAttribute('aria-pressed', 'false');
  }
  await expect(page.getByText('Falta dizer se agiu.')).toBeVisible();
  await verificarAcessibilidade(page);

  await agiu(page, 'Me ferir').getByRole('button', { name: 'Sim' }).click();
  await expect(page.getByText('Impulso 3 · agiu: Sim', { exact: true })).toBeVisible();
  await expect(page.getByText(/^Falta/)).toBeHidden();
  await expect(page.getByText('1 marcado')).toBeVisible();

  // Impulso 0 esconde "agiu?" e grava Não.
  await nota(page, 'Me ferir', 0).click();
  await expect(agiu(page, 'Me ferir')).toBeHidden();
  await expect(page.getByText('Impulso 0', { exact: true })).toBeVisible();
  // Outra nota volta a perguntar, sem resposta marcada.
  await nota(page, 'Me ferir', 2).click();
  await expect(agiu(page, 'Me ferir').getByRole('button', { name: 'Não' })).toHaveAttribute('aria-pressed', 'false');
  await agiu(page, 'Me ferir').getByRole('button', { name: 'Não' }).click();
  await expect(page.getByText('Impulso 2 · agiu: Não', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Desmarcar Me ferir' })).toBeVisible();
  await expect(nota(page, 'Me ferir', 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Impulso 2 · agiu: Não', { exact: true })).toBeVisible();

  // Tocar na nota escolhida tira a nota.
  await nota(page, 'Me ferir', 2).click();
  await expect(nota(page, 'Me ferir', 2)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('Falta a nota do impulso. Pode completar depois.')).toBeVisible();
});

test('linha marcada sem nota continua marcada e sem nota ao recarregar, e desmarca sem perguntar', async ({ page }) => {
  await page.goto('./dia/2026-10-18');
  await page.getByRole('button', { name: 'Marcar Gastar demais' }).click();
  await expect(page.getByText('Falta a nota do impulso. Pode completar depois.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Desmarcar Gastar demais' })).toBeVisible();
  await expect(page.getByText('Falta a nota do impulso. Pode completar depois.')).toBeVisible();
  for (const b of await impulso(page, 'Gastar demais').getByRole('button').all()) {
    await expect(b).toHaveAttribute('aria-pressed', 'false');
  }
  await verificarAcessibilidade(page);

  await page.getByRole('button', { name: 'Desmarcar Gastar demais' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Marcar Gastar demais' })).toBeVisible();
  await expect(page.getByText('Nada marcado', { exact: true })).toBeVisible();
});

test('desmarcar linha com respostas pergunta; Manter não muda nada e Desmarcar apaga só essa linha', async ({
  page,
}) => {
  await page.goto('./dia/2026-10-18');
  await responder(page, 'Me ferir', { intensidade: 3, seguiu: true });
  await responder(page, 'Gastar demais', { intensidade: 1 });

  await page.getByRole('button', { name: 'Desmarcar Me ferir' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Desmarcar Me ferir?' });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: 'Manter' }).click();
  await expect(page.getByText('Impulso 3 · agiu: Sim', { exact: true })).toBeVisible();
  await expect(page.getByText('2 marcados')).toBeVisible();

  await page.getByRole('button', { name: 'Desmarcar Me ferir' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Desmarcar' }).click();
  await expect(page.getByRole('button', { name: 'Marcar Me ferir' })).toBeVisible();
  await expect(impulso(page, 'Me ferir')).toBeHidden();
  await expect(page.getByText('Impulso 1 · agiu: Não', { exact: true })).toBeVisible();
  await expect(page.getByText('1 marcado')).toBeVisible();
});

test('"Me matar" com impulso 4 ou 5 mostra o CVV logo abaixo da linha, também ao recarregar e em Hoje', async ({
  page,
}) => {
  await page.goto('./dia/2026-10-18');
  await page.getByRole('button', { name: 'Marcar Me matar' }).click();
  await nota(page, 'Me matar', 3).click();
  await expect(page.getByRole('link', { name: 'Ligar para o 188' })).toBeHidden();
  await nota(page, 'Me matar', 4).click();
  const ligar = page.getByRole('link', { name: 'Ligar para o 188' });
  await expect(ligar).toHaveAttribute('href', 'tel:188');
  await expect(page.locator('[aria-live="polite"]').filter({ hasText: 'Apoio' })).toHaveText(
    'Apoio disponível logo abaixo de Me matar.',
  );
  // Logo abaixo da linha "Me matar", antes de "Me ferir".
  const linhaMatar = page.locator('li.linha').filter({ has: page.getByRole('button', { name: 'Desmarcar Me matar' }) });
  await expect(linhaMatar.getByRole('link', { name: 'Ligar para o 188' })).toBeVisible();
  const caixaLigar = await ligar.boundingBox();
  const caixaFerir = await page.getByRole('button', { name: 'Marcar Me ferir' }).boundingBox();
  expect(caixaLigar?.y ?? Infinity).toBeLessThan(caixaFerir?.y ?? 0);
  await verificarAcessibilidade(page);

  await page.reload();
  await expect(page.getByRole('link', { name: 'Ligar para o 188' })).toBeVisible();
  await nota(page, 'Me matar', 3).click();
  await expect(page.getByRole('link', { name: 'Ligar para o 188' })).toBeHidden();
  await nota(page, 'Me matar', 5).click();
  await agiu(page, 'Me matar').getByRole('button', { name: 'Não' }).click();
  await page.getByRole('button', { name: 'Concluir' }).click();
  await expect(page).toHaveURL(/\/hoje$/);
  await expect(page.getByText('Você não precisa passar por isso sozinho(a).')).toBeVisible();
});

test('o link antigo /item/:id abre a página rolada até a linha, com foco no botão dela', async ({ page }) => {
  await page.goto('./dia/2026-10-18');
  const id = await page
    .getByRole('button', { name: 'Marcar Gastar demais' })
    .evaluate((b) => b.id.replace(/^marca-/, ''));
  await page.goto('./hoje');
  await page.goto(`./dia/2026-10-18/item/${id}`);
  await expect(page).toHaveURL(new RegExp(`/dia/2026-10-18\\?c=${id}$`));
  const botao = page.getByRole('button', { name: 'Marcar Gastar demais' });
  await expect(botao).toBeFocused();
  await expect(botao).toBeInViewport();
});

test('preenche uma linha só com o teclado', async ({ page }) => {
  await page.goto('./dia/2026-10-18');
  await page.getByRole('button', { name: 'Marcar Usar drogas' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Desmarcar Usar drogas' })).toBeFocused();
  // Marcar → notas 0 a 5.
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
  await expect(nota(page, 'Usar drogas', 4)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(nota(page, 'Usar drogas', 4)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(agiu(page, 'Usar drogas').getByRole('button', { name: 'Sim' })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByText('Impulso 4 · agiu: Sim', { exact: true })).toBeVisible();
});

test('em 320 px as notas cabem numa linha, abaixo disso quebram 3 × 2, sem rolagem horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('./dia/2026-10-18');
  await page.getByRole('button', { name: 'Marcar Me ferir' }).click();
  await nota(page, 'Me ferir', 3).click();
  const linhas = async () => {
    const ys = new Set<number>();
    for (const b of await impulso(page, 'Me ferir').getByRole('button').all()) {
      const caixa = await b.boundingBox();
      expect(caixa?.width ?? 0).toBeGreaterThanOrEqual(44);
      expect(caixa?.height ?? 0).toBeGreaterThanOrEqual(44);
      ys.add(Math.round(caixa?.y ?? -1));
    }
    return ys.size;
  };
  const semRolagem = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(await linhas()).toBe(1);
  expect(await semRolagem()).toBe(true);

  // Mais estreito que 320 px (zoom, tela pequena): as notas quebram em 3 × 2.
  await page.setViewportSize({ width: 280, height: 640 });
  expect(await linhas()).toBe(2);
  expect(await semRolagem()).toBe(true);
  for (const b of await agiu(page, 'Me ferir').getByRole('button').all()) {
    const caixa = await b.boundingBox();
    expect(caixa?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});

test('dá para voltar até 6 dias, não para o futuro, e Concluir conta o dia', async ({ page }) => {
  await page.goto('./dia/2026-10-18');
  await expect(page.getByRole('button', { name: 'Próximo dia' })).toBeDisabled();
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Dia anterior' }).click();
  await expect(page.getByText('Segunda, 12 out')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Como foi na segunda?' })).toBeVisible();
  await expect(page.getByText('Você está editando um dia anterior.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dia anterior' })).toBeDisabled();

  // Antes do começo do diário (fora da janela) vai para o Histórico; futuro, para Hoje.
  await page.goto('./dia/2026-10-11');
  await expect(page).toHaveURL(/\/historico$/);
  await page.goto('./dia/2026-10-19');
  await expect(page).toHaveURL(/\/hoje$/);

  // Dia sem nada marcado também conta, se a pessoa concluir.
  await page.goto('./dia/2026-10-17');
  await page.getByRole('button', { name: 'Concluir' }).click();
  await expect(page.getByText('Sáb, 17 out registrado.')).toBeVisible();
  await expect(page.getByText('1 de 1 dia preenchido')).toBeVisible();
  await expect(page.getByRole('link', { name: /Sábado, 17 out: preenchido/ })).toBeVisible();
});

test.describe('concluir o dia', () => {
  test('dia bom: Concluir sem nada marcado registra hoje, volta a Hoje e o dia conta como preenchido', async ({
    page,
  }) => {
    await expect(page.getByRole('link', { name: 'Preencher o dia' })).toBeVisible();
    await page.getByRole('link', { name: 'Preencher o dia' }).click();
    await expect(page).toHaveTitle(/Página do dia/);
    await page.getByRole('button', { name: 'Concluir' }).click();
    await expect(page.getByText('Dia registrado.', { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/hoje$/);
    await expect(page.getByRole('link', { name: 'Domingo, 18 out, hoje: preenchido' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Continuar o dia' })).toBeVisible();
  });

  test('com 2 linhas incompletas num dia de 2 dias atrás, diz quantas faltam e até quando, sem tom de erro', async ({
    page,
  }) => {
    await page.goto('./dia/2026-10-16');
    await expect(page.getByText('Você está editando um dia anterior. Dá para editar até qui, 22 out.')).toBeVisible();
    await page.getByRole('button', { name: 'Marcar Me ferir', exact: true }).click();
    await page.getByRole('button', { name: 'Marcar Gastar demais', exact: true }).click();
    await nota(page, 'Gastar demais', 3).click();
    await expect(page.getByText('Falta dizer se agiu.')).toBeVisible();
    await page.getByRole('button', { name: 'Concluir' }).click();

    const aviso = page.getByText(
      'Dia registrado. Falta a nota de 2 comportamentos, dá para completar até qui, 22 out.',
    );
    await expect(aviso).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: 'Dia registrado' })).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'Dia registrado' })).toHaveCount(1);
    await expect(page).toHaveURL(/\/hoje$/);
  });

  test('num dia de 3 dias atrás, o aviso mostra a data limite real', async ({ page }) => {
    await page.goto('./dia/2026-10-15');
    await expect(page.getByText('Você está editando um dia anterior. Dá para editar até qua, 21 out.')).toBeVisible();
  });

  test('em Hoje, o botão diz "Preencher o dia" e, depois de marcar uma habilidade, "Continuar o dia"', async ({
    page,
  }) => {
    await expect(page.getByRole('link', { name: 'Preencher o dia' })).toBeVisible();
    await page.getByRole('link', { name: 'Preencher o dia' }).click();
    await marcarNoDia(page, { habilidades: [['Tolerância ao Mal-estar', 'TIP']] });
    await page.getByRole('link', { name: 'Voltar ao início' }).click();
    await expect(page.getByRole('link', { name: 'Continuar o dia' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Preencher o dia' })).toHaveCount(0);
  });
});

test.describe('novo comportamento-alvo', () => {
  const folha = (page: Page) => page.getByRole('dialog', { name: 'Novo comportamento-alvo' });
  const abrir = (page: Page) => page.getByRole('button', { name: 'Novo comportamento-alvo' }).click();

  test('criado pela folha num dia anterior, fica marcado e aberto, recebe o foco e aparece a partir daquele dia', async ({
    page,
  }) => {
    await page.goto('./dia/2026-10-17');
    await abrir(page);
    await expect(folha(page)).toBeVisible();
    await expect(folha(page).getByText('Ele aparece a partir deste dia.')).toBeVisible();
    await verificarAcessibilidade(page);

    await folha(page).getByRole('textbox', { name: 'Novo comportamento-alvo' }).fill('Isolar-me');
    await folha(page).getByRole('button', { name: 'Adicionar' }).click();

    await expect(folha(page)).toBeHidden();
    await expect(page).toHaveURL(/\/dia\/2026-10-17$/);
    await expect(page.getByRole('button', { name: 'Desmarcar Isolar-me' })).toBeVisible();
    await expect(impulso(page, 'Isolar-me')).toBeFocused();
    await expect(page.getByText('Falta a nota do impulso. Pode completar depois.')).toBeVisible();
    await nota(page, 'Isolar-me', 2).click();
    await agiu(page, 'Isolar-me').getByRole('button', { name: 'Sim', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Desmarcar Isolar-me' })).toHaveAccessibleDescription(
      'Impulso 2 · agiu: Sim',
    );

    await page.getByRole('button', { name: 'Dia anterior' }).click();
    await expect(page.getByText('Isolar-me')).toBeHidden();
    await page.getByRole('button', { name: 'Próximo dia' }).click();
    await page.getByRole('button', { name: 'Próximo dia' }).click();
    await expect(page.getByRole('button', { name: 'Marcar Isolar-me' })).toBeVisible();
  });

  test('nome vazio ou repetido: erro abaixo do campo e a folha continua aberta', async ({ page }) => {
    await page.goto('./dia/2026-10-18');
    await abrir(page);
    const campo = folha(page).getByRole('textbox', { name: 'Novo comportamento-alvo' });
    await folha(page).getByRole('button', { name: 'Adicionar' }).click();
    await expect(campo).toHaveAttribute('aria-invalid', 'true');
    await expect(folha(page)).toBeVisible();

    await campo.fill('Gastar demais');
    await campo.press('Enter');
    await expect(campo).toHaveAccessibleDescription(/Já existe um comportamento com esse nome/);
    await expect(folha(page)).toBeVisible();
    await expect(page.getByRole('button', { name: /Marcar Gastar demais|Desmarcar Gastar demais/ })).toHaveCount(1);
  });

  test('Esc e o voltar do sistema fecham só a folha e devolvem o foco ao botão', async ({ page }) => {
    await page.goto('./dia/2026-10-18');
    await abrir(page);
    await expect(folha(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(folha(page)).toBeHidden();
    await expect(page).toHaveURL(/\/dia\/2026-10-18$/);
    await expect(page.getByRole('button', { name: 'Novo comportamento-alvo' })).toBeFocused();

    await abrir(page);
    await expect(folha(page)).toBeVisible();
    await page.goBack();
    await expect(folha(page)).toBeHidden();
    await expect(page).toHaveURL(/\/dia\/2026-10-18$/);
    await expect(page.getByRole('heading', { name: 'Como foi hoje?' })).toBeVisible();

    await abrir(page);
    await folha(page).getByRole('button', { name: 'Cancelar' }).click();
    await expect(folha(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Novo comportamento-alvo' })).toBeFocused();
  });

  test('o link antigo /dia/<data>/novo abre a página com a folha aberta; não há mais rota de formulário', async ({
    page,
  }) => {
    await page.goto('./dia/2026-10-17/novo');
    await expect(page).toHaveURL(/\/dia\/2026-10-17$/);
    await expect(page.getByRole('heading', { name: 'Como foi ontem?' })).toBeVisible();
    await expect(folha(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(folha(page)).toBeHidden();
    await expect(page).toHaveURL(/\/dia\/2026-10-17$/);
  });
});

test('Hoje resume o dia e a semana', async ({ page }) => {
  await page.goto('./dia/2026-10-16');
  await responder(page, 'Usar drogas', { intensidade: 2, seguiu: true });
  await page.goto('./dia/2026-10-18');
  await responder(page, 'Me ferir', { intensidade: 3 });
  await marcarNoDia(page, { habilidades: [['Atenção Plena', 'Mente Sábia']], uso: 5 });
  await page.getByRole('link', { name: 'Voltar ao início' }).click();
  await expect(page.getByText('2 de 3 dias preenchidos · faltou sábado')).toBeVisible();
  await expect(page.getByText('1 marcado')).toBeVisible();
  // O resumo de Hoje não cita habilidades por comportamento.
  await expect(page.getByText('1 habilidade')).toBeHidden();
  await expect(page.getByRole('link', { name: 'Continuar o dia' })).toBeVisible();
});

test.describe('habilidades e H do dia', () => {
  test('marca habilidade sem responder H nem marcar comportamento, e continua marcada ao recarregar', async ({
    page,
  }) => {
    await page.goto('./dia/2026-10-18');
    await expect(page.getByRole('heading', { name: 'Habilidades usadas hoje' })).toBeVisible();
    await expect(page.getByText('Sem resposta')).toBeVisible();
    // Nunca desabilitada por causa de H.
    for (const chip of await page.locator('.habilidade').all()) await expect(chip).toBeEnabled();

    await page.getByRole('button', { name: /^Tolerância ao Mal-estar/ }).click();
    const tip = page.getByRole('button', { name: 'TIP', exact: true });
    await tip.click();
    await expect(tip).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Marcadas hoje (1)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Desmarcar TIP' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Tolerância ao Mal-estar \(1 marcada\)/ })).toBeVisible();

    await page.getByRole('button', { name: /^Efetividade Interpessoal/ }).click();
    await expect(page.getByRole('heading', { level: 3, name: 'Caminho do Meio' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Caminho do Meio/ })).toHaveCount(0);
    await verificarAcessibilidade(page);

    await page.reload();
    await expect(page.getByText('Marcadas hoje (1)')).toBeVisible();
    await expect(page.getByText('Nada marcado · 1 habilidade', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /^Tolerância ao Mal-estar/ }).click();
    await expect(page.getByRole('button', { name: 'TIP', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('responde H e limpa com Desfazer, sem mexer nas habilidades', async ({ page }) => {
    await page.goto('./dia/2026-10-17');
    await expect(page.getByRole('heading', { name: 'Uso de habilidades neste dia · opcional' })).toBeVisible();
    await marcarNoDia(page, { habilidades: [['Atenção Plena', 'Mente Sábia']] });
    const grupo = page.getByRole('radiogroup', { name: 'Uso de habilidades neste dia · opcional' });
    await grupo.getByRole('radio', { name: '5 · Tentei, usei, ajudaram' }).click();
    await expect(page.getByText('Resposta: 5 · Tentei, usei, ajudaram')).toBeVisible();
    // Tocar de novo não desmarca.
    await grupo.getByRole('radio', { name: '5 · Tentei, usei, ajudaram' }).click();
    await expect(grupo.getByRole('radio', { name: '5 · Tentei, usei, ajudaram' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await verificarAcessibilidade(page);

    await page.getByRole('button', { name: 'Limpar resposta' }).click();
    await expect(page.getByText('Sem resposta')).toBeVisible();
    await expect(page.getByText('Resposta da escala apagada.')).toBeVisible();
    await expect(page.getByText('Marcadas neste dia (1)')).toBeVisible();
    await page.getByRole('button', { name: 'Desfazer' }).click();
    await expect(page.getByText('Resposta: 5 · Tentei, usei, ajudaram')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Resposta: 5 · Tentei, usei, ajudaram')).toBeVisible();
  });

  test('dia antigo mostra a união das habilidades, a maior nota e a frase do formato antigo', async ({ page }) => {
    await page.goto('./dia/2026-10-16');
    await expect(page.getByRole('heading', { name: 'Habilidades usadas neste dia' })).toBeVisible();
    // Semeia o dia como o app antigo gravava: H e habilidades por comportamento.
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((ok, falha) => {
        const req = indexedDB.open('cartao-diario');
        req.onsuccess = () => ok(req.result);
        req.onerror = () => falha(req.error);
      });
      const ler = <T>(loja: string) =>
        new Promise<T[]>((ok) => {
          const req = db.transaction(loja).objectStore(loja).getAll();
          req.onsuccess = () => ok(req.result as T[]);
        });
      const comportamentos = await ler<{ id: string; chave?: string }>('comportamentos');
      const id = (chave: string) => comportamentos.find((c) => c.chave === chave)?.id;
      const t = '2026-10-16T22:00:00.000Z';
      const tx = db.transaction('registros', 'readwrite');
      const base = { data: '2026-10-16', seguiu: false, criadoEm: t, atualizadoEm: t };
      tx.objectStore('registros').put({
        ...base,
        comportamentoId: id('me-ferir'),
        intensidade: 2,
        usoHabilidade: 3,
        habilidades: ['tolerancia.tip', 'interpessoal.dear'],
      });
      tx.objectStore('registros').put({
        ...base,
        comportamentoId: id('usar-drogas'),
        intensidade: 4,
        usoHabilidade: 5,
        habilidades: ['tolerancia.tip', 'interpessoal.man'],
      });
      await new Promise((ok) => (tx.oncomplete = ok));
      db.close();
    });
    await page.reload();

    await expect(page.getByText('Resposta: 5 · Tentei, usei, ajudaram')).toBeVisible();
    await expect(page.getByText('Marcadas neste dia (2)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Desmarcar DEAR MAN' })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Desmarcar TIP' })).toHaveCount(1);
    const frase = page.getByText(
      'Registrado no formato antigo, uma nota por comportamento: mostramos a maior nota do dia.',
    );
    await expect(frase).toBeVisible();
    await verificarAcessibilidade(page);

    // A primeira mudança no bloco grava no modelo novo e a frase some.
    await page.getByRole('button', { name: 'Desmarcar TIP' }).click();
    await expect(page.getByText('Marcadas neste dia (1)')).toBeVisible();
    await expect(frase).toBeHidden();
    await expect(page.getByText('Resposta: 5 · Tentei, usei, ajudaram')).toBeVisible();
    // O foco foi para o próximo marcado.
    await expect(page.getByRole('button', { name: 'Desmarcar DEAR MAN' })).toBeFocused();
  });

  test('dá para marcar, desmarcar, responder e limpar só com o teclado', async ({ page }) => {
    await page.goto('./dia/2026-10-18');
    const atencao = page.getByRole('button', { name: /^Atenção Plena/ });
    await atencao.focus();
    // Abas → chips do módulo.
    for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Mente Sábia', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Mente Sábia', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // Marcar → (?) da mesma habilidade → próxima.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'O que é Mente Sábia?' })).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: 'Observe', exact: true })).toHaveAttribute('aria-pressed', 'true');

    // Desmarcar por "Marcadas hoje": o foco vai ao próximo e, no último, ao início do bloco.
    await page.getByRole('button', { name: 'Desmarcar Mente Sábia' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Desmarcar Observe' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByText(/^Marcadas hoje/)).toBeHidden();
    await expect(page.getByRole('searchbox', { name: 'Buscar habilidade' })).toBeFocused();

    // Do início do bloco até a escala H.
    await page.getByRole('radio', { name: /^7 · / }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Resposta: 7 · Usei automaticamente, ajudou')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Limpar resposta' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Sem resposta')).toBeVisible();
    await expect(page.getByRole('radio', { name: /^0 · / })).toBeFocused();
  });

  test('busca pelo nome que a pessoa usa, marca um resultado e limpa com ✕ e com Esc', async ({ page }) => {
    await page.goto('./dia/2026-10-18');
    await marcarNoDia(page, { habilidades: [['Tolerância ao Mal-estar', 'TIP']] });
    await page.getByRole('button', { name: /^Regulação Emocional/ }).click();
    const campo = page.getByRole('searchbox', { name: 'Buscar habilidade' });
    await expect(campo).toHaveAttribute('placeholder', 'Pelo nome que você usa');

    await campo.fill('atenção aos pensamentos');
    await expect(page.getByText('1 habilidade encontrada')).toBeVisible();
    await expect(page.locator('[aria-live="polite"]').filter({ hasText: 'encontrada' })).toHaveText(
      '1 habilidade encontrada',
    );
    const resultado = page.getByRole('button', { name: 'Mindfulness dos pensamentos', exact: true });
    await expect(resultado).toHaveAccessibleDescription(
      'Também chamada de: Atenção aos pensamentos Tolerância ao Mal-estar',
    );
    await expect(page.getByRole('group', { name: 'Módulos de habilidades' })).toBeHidden();
    // Marcadas que não batem continuam visíveis.
    await expect(page.getByRole('button', { name: 'Desmarcar TIP' })).toBeVisible();
    await verificarAcessibilidade(page);

    await resultado.click();
    await expect(resultado).toHaveAttribute('aria-pressed', 'true');
    await expect(campo).toHaveValue('atenção aos pensamentos');
    await expect(page.getByText('Marcadas hoje (2)')).toBeVisible();

    await campo.fill('cope ahead');
    await expect(page.getByRole('button', { name: 'Antecipação', exact: true })).toHaveAccessibleDescription(
      'Em inglês: Cope ahead Regulação Emocional',
    );
    await page.getByRole('button', { name: 'Limpar busca' }).click();
    await expect(campo).toHaveValue('');
    await expect(campo).toBeFocused();
    // Volta na aba em que estava.
    await expect(page.getByRole('button', { name: /^Regulação Emocional/ })).toHaveAttribute('aria-pressed', 'true');

    await campo.fill('dear');
    await expect(page.getByRole('button', { name: 'DEAR MAN', exact: true })).toHaveCount(1);
    await campo.press('Escape');
    await expect(campo).toHaveValue('');
    await expect(page.getByRole('group', { name: 'Módulos de habilidades' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('searchbox', { name: 'Buscar habilidade' })).toHaveValue('');
    await expect(page.getByText('Marcadas hoje (2)')).toBeVisible();
  });

  test('a busca volta vazia ao trocar de dia pelas setas, e a região da contagem fica sempre renderizada', async ({
    page,
  }) => {
    await page.goto('./dia/2026-10-18');
    const campo = page.getByRole('searchbox', { name: 'Buscar habilidade' });
    const contagem = page.locator('.busca__contagem');
    // A região viva existe e está no layout antes de receber texto.
    await expect(contagem).toHaveAttribute('aria-live', 'polite');
    await expect(contagem).not.toHaveCSS('display', 'none');
    await campo.fill('tip');
    await expect(contagem).toHaveText('1 habilidade encontrada');
    await expect(page.getByRole('group', { name: 'Módulos de habilidades' })).toBeHidden();

    await page.getByRole('button', { name: 'Dia anterior' }).click();
    await expect(page).toHaveURL(/\/dia\/2026-10-17$/);
    await expect(campo).toHaveValue('');
    await expect(contagem).toHaveText('');
    await expect(contagem).not.toHaveCSS('display', 'none');
    await expect(page.getByRole('group', { name: 'Módulos de habilidades' })).toBeVisible();
  });

  test('busca sem resultado mostra o cartão e "Limpar busca" devolve as abas e o foco', async ({ page }) => {
    await page.goto('./dia/2026-10-18');
    const campo = page.getByRole('searchbox', { name: 'Buscar habilidade' });
    await campo.fill('respiração quadrada');
    await expect(page.getByText('Nenhuma habilidade encontrada')).toBeVisible();
    await expect(page.getByText('Não achamos “respiração quadrada” no catálogo.', { exact: false })).toBeVisible();
    await verificarAcessibilidade(page);
    await page.getByRole('button', { name: 'Limpar busca' }).last().click();
    await expect(campo).toBeFocused();
    await expect(page.getByRole('group', { name: 'Módulos de habilidades' })).toBeVisible();
    await expect(page.getByText('Nenhuma habilidade encontrada')).toBeHidden();
  });

  test('borda do campo e trilho do interruptor desligado têm contraste de pelo menos 3:1', async ({ page }) => {
    await page.goto('./dia/2026-10-18');
    await expect(page.getByRole('searchbox', { name: 'Buscar habilidade' })).toBeVisible();
    const cores = await page.evaluate(() => {
      const estilo = getComputedStyle(document.documentElement);
      const campo = document.querySelector('input[type="search"]');
      return {
        borda: campo ? getComputedStyle(campo).borderTopColor : '',
        controle: estilo.getPropertyValue('--cd-borda-controle').trim(),
        superficie: estilo.getPropertyValue('--cd-superficie').trim(),
        fundo: estilo.getPropertyValue('--cd-fundo').trim(),
      };
    });
    expect(rgb(cores.borda)).toEqual(rgb(cores.controle));
    expect(contraste(cores.controle, cores.superficie)).toBeGreaterThanOrEqual(3);
    expect(contraste(cores.controle, cores.fundo)).toBeGreaterThanOrEqual(3);

    await page.goto('./ajustes');
    const trilho = page.getByRole('switch', { name: 'Lembrete diário' });
    // O primeiro acesso deixa o lembrete ligado.
    await expect(trilho).toHaveAttribute('aria-checked', 'true');
    await trilho.click();
    await expect(trilho).toHaveAttribute('aria-checked', 'false');
    const fundoTrilho = await trilho.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(rgb(fundoTrilho)).toEqual(rgb(cores.controle));
  });

  test('se a gravação falha, o chip volta ao estado anterior e aparece o aviso', async ({ page }) => {
    await page.goto('./dia/2026-10-18');
    await expect(page.getByRole('heading', { name: 'Habilidades usadas hoje' })).toBeVisible();
    await page.evaluate(() => {
      const original = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<typeof original>) {
        if (this.name === 'dias') throw new DOMException('Cheio', 'QuotaExceededError');
        return original.apply(this, args);
      };
    });
    const mente = page.getByRole('button', { name: 'Mente Sábia', exact: true });
    await mente.click();
    await expect(page.getByText('Não deu para salvar a habilidade. Tente de novo.')).toBeVisible();
    await expect(mente).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByText(/^Marcadas hoje/)).toBeHidden();
  });
});
