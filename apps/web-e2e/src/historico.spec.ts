import { expect, test, type Page } from '@playwright/test';
import { configurar, semear, verificarAcessibilidade, type RegistroSemeado } from './apoio';

/** Três semanas de uso até domingo, 18 de outubro (hoje nos testes). */
async function semearTresSemanas(page: Page): Promise<void> {
  const registros: RegistroSemeado[] = [
    { data: '2026-10-14', nome: 'Me ferir', intensidade: 4, seguiu: false },
    { data: '2026-10-14', nome: 'Gastar demais', intensidade: 2, seguiu: null },
    { data: '2026-10-08', nome: 'Gastar demais', intensidade: 3, seguiu: true },
    { data: '2026-09-28', nome: 'Me ferir', intensidade: 1, seguiu: false },
  ];
  await semear(page, {
    registros,
    dias: [
      {
        data: '2026-10-14',
        habilidades: ['tolerancia.tip', 'regulacao.acao-oposta', 'atencao-plena.mente-sabia'],
        anotacao: 'Dia pesado, mas liguei para a minha irmã.\nSegunda linha.',
      },
      { data: '2026-10-17', concluido: true },
    ],
  });
}

test.beforeEach(async ({ page }) => {
  await configurar(page, ['Gastar demais']);
});

test('3 semanas de uso: dias agrupados por semana, do mais recente ao mais antigo, com a aba Semana ativa', async ({
  page,
}) => {
  await semearTresSemanas(page);
  await page.goto('./historico');

  await expect(page.getByRole('heading', { level: 1, name: 'Histórico' })).toBeVisible();
  await expect(page.getByText('Suas páginas do diário, da mais recente para a mais antiga.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Semana', exact: true })).toHaveAttribute('aria-current', 'page');
  // As semanas (o lembrete de backup, no fim, também tem um h2).
  await expect(page.locator('section.semana').getByRole('heading', { level: 2 })).toHaveText([
    '12–18 out · esta semana',
    '5–11 out',
    '28 set–4 out',
  ]);

  // Hoje no topo; nada de amanhã.
  const semana = page.getByRole('region', { name: '12–18 out · esta semana' });
  const dias = semana.getByRole('link', { name: /^(Domingo|Sábado|Sexta|Quinta|Quarta|Terça|Segunda),/ });
  await expect(dias).toHaveCount(7);
  await expect(dias.first()).toHaveAccessibleName('Domingo, 18 de outubro, hoje: ainda não preenchido');
  await expect(dias.first()).toHaveAttribute('href', /\/dia\/2026-10-18\?origem=historico$/);

  const quarta = semana.getByRole('link', { name: /^Quarta, 14 de outubro/ });
  await expect(quarta).toHaveAccessibleName(
    'Quarta, 14 de outubro: Me ferir, impulso 4, não agiu; Gastar demais, impulso 2; 3 habilidades; anotação: Dia pesado, mas liguei para a minha irmã.',
  );
  await expect(quarta.locator('cd-selo-intensidade')).toHaveText('4');
  await expect(quarta).toContainText('Me ferir 4 · não agiu');
  await expect(quarta).toContainText('Gastar demais 2');
  await expect(quarta).toContainText('3 habilidades');
  await expect(semana.getByRole('link', { name: /^Sábado, 17 de outubro/ })).toContainText(
    'Nada marcado: tudo conta como 0',
  );

  // Sem registro: texto neutro, sem cor de alerta nem borda tracejada.
  const semRegistro = semana.getByRole('link', { name: 'Sexta, 16 de outubro: sem registro' });
  await expect(semRegistro).toContainText('Sem registro');
  const estilo = await semRegistro.evaluate((a) => {
    const li = a.closest('li') as HTMLElement;
    return { borda: getComputedStyle(li).borderTopStyle, fundo: getComputedStyle(li).backgroundColor };
  });
  expect(estilo.borda).not.toBe('dashed');

  // 3 dias seguidos sem registro fora da janela: uma linha só, sem link.
  const anterior = page.getByRole('region', { name: '5–11 out' });
  await expect(anterior.getByRole('listitem').filter({ hasText: '9 a 11 out · sem registro' })).toBeVisible();
  await expect(anterior.getByRole('link', { name: /sem registro/ })).toHaveCount(0);

  await expect(page.getByRole('link', { name: /CVV 188/ })).toBeVisible();
  await verificarAcessibilidade(page);
});

test('semana em aberto leva a "Fechar a semana"; fechada, a "Ver fechamento"; e o fechamento volta ao Histórico', async ({
  page,
}) => {
  await semearTresSemanas(page);
  await page.goto('./historico');
  const atual = page.getByRole('region', { name: '12–18 out · esta semana' });
  await expect(atual.getByText('Em aberto', { exact: true })).toBeVisible();
  await atual.getByRole('link', { name: 'Fechar a semana' }).click();
  await expect(page).toHaveURL(/\/semana\/2026-10-12$/);
  await page.getByRole('button', { name: 'Salvar semana' }).click();
  await page.getByRole('link', { name: 'Histórico', exact: true }).click();
  await expect(page).toHaveURL(/\/historico$/);
  await page
    .getByRole('region', { name: '12–18 out · esta semana' })
    .getByRole('link', { name: 'Ver fechamento' })
    .click();
  await expect(page).toHaveURL(/\/semana\/2026-10-12$/);

  await page.goto('./semana/anteriores');
  await expect(page).toHaveURL(/\/historico$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Histórico' })).toBeVisible();
});

test('renomear um comportamento mostra o nome novo no dia antigo; tocar no dia antigo abre a leitura', async ({
  page,
}) => {
  await semearTresSemanas(page);
  await page.goto('./ajustes/comportamentos');
  await page.getByRole('button', { name: 'Renomear Gastar demais' }).click();
  await page.getByLabel('Novo nome').fill('Comprar por impulso');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Nome atualizado.')).toBeVisible();

  await page.goto('./historico');
  const dia = page.getByRole('link', { name: /^Quinta, 8 de outubro/ });
  await expect(dia).toContainText('Comprar por impulso 3 · agiu');
  await dia.click();
  await expect(page).toHaveURL(/\/dia\/2026-10-08\?origem=historico$/);
  await expect(page.getByText('Só para leitura. Dava para editar até 14 out.')).toBeVisible();
  await expect(page.getByText('Comprar por impulso · agiu: Sim')).toBeVisible();
});

test('só hoje, sem nada: "Seu diário começa hoje…" e "Preencher hoje", também a 320 px', async ({ page }) => {
  await page.goto('./historico');
  await expect(
    page.getByText('Seu diário começa hoje. Cada dia que você registrar vira uma página aqui.'),
  ).toBeVisible();
  await verificarAcessibilidade(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await verificarAcessibilidade(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('link', { name: 'Preencher hoje', exact: true }).click();
  await expect(page).toHaveURL(/\/dia\/2026-10-18$/);
});

test('com dados, a 320 px, sem rolagem horizontal e sem violações de acessibilidade', async ({ page }) => {
  await semearTresSemanas(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('./historico');
  await expect(page.getByRole('heading', { level: 2, name: '5–11 out' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await verificarAcessibilidade(page);
});

test.describe('carga por partes', () => {
  test('3 anos de dados: a primeira tela mostra 4 semanas e, tocando até o fim, aparece o começo do diário', async ({
    page,
  }) => {
    test.slow();
    // Cerca de 1.100 dias, um registro por dia, de 18 out 2023 a 18 out 2026.
    const registros: RegistroSemeado[] = [];
    const inicio = Date.UTC(2023, 9, 18);
    for (let i = 0; i <= 1096; i++) {
      const data = new Date(inicio + i * 86_400_000).toISOString().slice(0, 10);
      registros.push({ data, nome: 'Me ferir', intensidade: i % 6, seguiu: i % 6 === 0 ? false : i % 2 === 0 });
    }
    await semear(page, { registros });
    await page.goto('./historico');

    const titulos = page.locator('section.semana h2');
    await expect(titulos).toHaveCount(4);
    await expect(titulos.first()).toHaveText('12–18 out · esta semana');
    await expect(page.getByRole('link', { name: /^(Domingo|Sábado|Sexta|Quinta|Quarta|Terça|Segunda),/ })).toHaveCount(
      28,
    );
    const mais = page.getByRole('button', { name: 'Mostrar semanas anteriores' });
    await expect(mais).toBeVisible();

    await mais.click();
    await expect(titulos).toHaveCount(8);
    await expect(page.getByText('Mais 4 semanas carregadas.', { exact: true })).toBeAttached();
    await expect(titulos.nth(4)).toBeFocused();
    await verificarAcessibilidade(page);

    // 157 semanas: 40 lotes de 4. Cada toque espera a lista crescer (a tela atualiza depois do clique).
    for (let lote = 3; lote <= 40; lote++) {
      await mais.click();
      await expect(titulos).toHaveCount(Math.min(lote * 4, 157));
    }
    await expect(mais).toHaveCount(0);
    await expect(page.getByText('Começo do seu diário: 18 out 2023.')).toBeVisible();
    await expect(page.getByText(/Este é o começo do seu diário\.$/)).toBeAttached();
    await expect(titulos.last()).toHaveText('16–22 out');
    await expect(page.getByRole('link', { name: /CVV 188/ })).toBeVisible();
  });

  test('com a leitura do banco falhando, mostra o erro e "Tentar de novo", sem violações de acessibilidade', async ({
    page,
  }) => {
    await semear(page, { registros: [{ data: '2026-10-14', nome: 'Me ferir', intensidade: 2, seguiu: false }] });
    await page.goto('./historico');
    await expect(page.getByRole('heading', { level: 2, name: '12–18 out · esta semana' })).toBeVisible();

    // O banco passa a falhar e outra aba avisa que gravou: a releitura falha.
    const quebrarBanco = () =>
      page.evaluate(() => {
        // O Dexie guarda a própria referência de `transaction`; a leitura passa por `objectStore`.
        const w = window as unknown as { lojaOriginal?: typeof IDBTransaction.prototype.objectStore };
        w.lojaOriginal ??= IDBTransaction.prototype.objectStore;
        IDBTransaction.prototype.objectStore = function () {
          throw new DOMException('Armazenamento indisponível', 'UnknownError');
        };
        new BroadcastChannel('cartao-diario-mudancas').postMessage('salvo');
      });
    await quebrarBanco();
    await expect(
      page.getByText('Não deu para abrir o histórico agora. Seus registros continuam guardados neste celular.'),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /CVV 188/ })).toBeVisible();
    await verificarAcessibilidade(page);

    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByText('Se continuar, feche e abra o app de novo.')).toBeVisible();

    await page.evaluate(() => {
      const w = window as unknown as { lojaOriginal: typeof IDBTransaction.prototype.objectStore };
      IDBTransaction.prototype.objectStore = w.lojaOriginal;
    });
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByRole('heading', { level: 2, name: '12–18 out · esta semana' })).toBeVisible();
    await expect(page.getByText('Não deu para abrir o histórico agora.', { exact: false })).toHaveCount(0);
  });
});

test.describe('folhear a partir do Histórico e voltar ao mesmo ponto', () => {
  const anuncio = (page: Page) => page.locator('main > p[aria-live="polite"]');
  const seletor = (page: Page) => page.getByRole('group', { name: 'Escolher o dia' });
  const fimDaPagina = (page: Page) => page.getByRole('group', { name: 'Outros dias' });

  test('do 6º dia atrás, "Dia anterior" abre a leitura; "Próximo dia" volta à edição; voltar leva à linha do dia', async ({
    page,
  }) => {
    await semearTresSemanas(page);
    await page.goto('./historico');
    await page.getByRole('link', { name: /^Segunda, 12 de outubro/ }).click();
    await expect(page).toHaveURL(/\/dia\/2026-10-12\?origem=historico$/);
    await expect(page.getByRole('button', { name: 'Concluir' })).toBeVisible();

    // Seletor do topo: o foco fica no botão tocado, e o anúncio diz a data e o modo.
    const anterior = seletor(page).getByRole('button', { name: 'Dia anterior' });
    await anterior.click();
    await expect(page).toHaveURL(/\/dia\/2026-10-11\?origem=historico$/);
    await expect(page.getByText('Só para leitura. Dava para editar até 17 out.')).toBeVisible();
    await expect(anuncio(page)).toHaveText('Domingo, 11 de outubro. Só leitura.');
    await expect(anterior).toBeFocused();
    await expect(fimDaPagina(page).getByRole('button', { name: 'Dia anterior' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Voltar ao histórico' })).toHaveCount(2);
    await verificarAcessibilidade(page);

    // Botões do fim: o foco vai para o título do novo dia.
    await fimDaPagina(page).getByRole('button', { name: 'Próximo dia' }).click();
    await expect(page).toHaveURL(/\/dia\/2026-10-12\?origem=historico$/);
    await expect(page.getByRole('button', { name: 'Concluir' })).toBeVisible();
    await expect(anuncio(page)).toHaveText('Segunda, 12 de outubro. Dá para editar.');
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    // Em edição, os botões do fim ficam acima do rodapé fixo, sem cobrir o "Concluir".
    await fimDaPagina(page).getByRole('button', { name: 'Próximo dia' }).scrollIntoViewIfNeeded();
    const caixaFim = await page.getByRole('button', { name: 'Voltar ao histórico' }).last().boundingBox();
    const caixaRodape = await page.locator('.cd-rodape').boundingBox();
    expect((caixaFim?.y ?? 0) + (caixaFim?.height ?? 0)).toBeLessThanOrEqual(caixaRodape?.y ?? 0);

    await fimDaPagina(page).getByRole('button', { name: 'Dia anterior' }).click();
    await fimDaPagina(page).getByRole('button', { name: 'Dia anterior' }).click();
    await expect(page).toHaveURL(/\/dia\/2026-10-10\?origem=historico$/);

    // Voltar do navegador: uma vez só, de volta ao Histórico, com o foco na linha do último dia aberto.
    await page.goBack();
    await expect(page).toHaveURL(/\/historico$/);
    const linha = page.locator('#sequencia-2026-10-09');
    await expect(linha).toBeFocused();
    await expect(linha).toBeInViewport();
  });

  test('a seta "Voltar ao histórico" leva à linha do dia; aberto direto pela URL, leva a /historico', async ({
    page,
  }) => {
    await semearTresSemanas(page);
    await page.goto('./historico');
    await page.getByRole('link', { name: /^Quarta, 14 de outubro/ }).click();
    for (let i = 0; i < 3; i++) await seletor(page).getByRole('button', { name: 'Dia anterior' }).click();
    await expect(page).toHaveURL(/\/dia\/2026-10-11\?origem=historico$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Domingo, 11 de outubro' })).toBeVisible();
    await page.locator('header').getByRole('button', { name: 'Voltar ao histórico' }).click();
    await expect(page).toHaveURL(/\/historico$/);
    await expect(page.locator('#sequencia-2026-10-09')).toBeFocused();

    // Abrindo o mesmo dia direto, sem entrada anterior do app, a seta não fecha o app: vai para o Histórico.
    await page.goto('./dia/2026-10-08?origem=historico');
    await expect(page.getByRole('heading', { level: 1, name: 'Quinta, 8 de outubro' })).toBeVisible();
    await page.locator('header').getByRole('button', { name: 'Voltar ao histórico' }).click();
    await expect(page).toHaveURL(/\/historico$/);
    await expect(page.locator('#dia-2026-10-08')).toBeFocused();
  });

  test('dia da 6ª semana, depois de carregar mais: voltar reabre 2 lotes e foca a linha dele, visível', async ({
    page,
  }) => {
    const registros: RegistroSemeado[] = [];
    for (let i = 0; i < 10; i++) {
      const data = new Date(Date.UTC(2026, 9, 12) - i * 7 * 86_400_000).toISOString().slice(0, 10);
      registros.push({ data, nome: 'Me ferir', intensidade: 2, seguiu: false });
    }
    await semear(page, { registros });
    await page.goto('./historico');
    await page.getByRole('button', { name: 'Mostrar semanas anteriores' }).click();
    const titulos = page.locator('section.semana h2');
    await expect(titulos).toHaveCount(8);
    await page.getByRole('link', { name: /^Segunda, 7 de setembro/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Segunda, 7 de setembro' })).toBeVisible();
    await fimDaPagina(page).getByRole('button', { name: 'Próximo dia' }).click();
    await expect(page).toHaveURL(/\/dia\/2026-09-08\?origem=historico$/);
    await fimDaPagina(page).getByRole('button', { name: 'Dia anterior' }).click();
    await expect(page).toHaveURL(/\/dia\/2026-09-07\?origem=historico$/);

    await page.goBack();
    await expect(page).toHaveURL(/\/historico$/);
    await expect(titulos).toHaveCount(8);
    const linha = page.locator('#dia-2026-09-07');
    await expect(linha).toBeFocused();
    await expect(linha).toBeInViewport();
  });

  test('saindo do dia por "Concluir", o Histórico seguinte abre do topo, sem voltar ao dia nem aos lotes abertos', async ({
    page,
  }) => {
    const registros: RegistroSemeado[] = [];
    for (let i = 0; i < 10; i++) {
      const data = new Date(Date.UTC(2026, 9, 12) - i * 7 * 86_400_000).toISOString().slice(0, 10);
      registros.push({ data, nome: 'Me ferir', intensidade: 2, seguiu: false });
    }
    await semear(page, { registros });
    await page.goto('./historico');
    const titulos = page.locator('section.semana h2');
    await page.getByRole('button', { name: 'Mostrar semanas anteriores' }).click();
    await expect(titulos).toHaveCount(8);
    await page.getByRole('link', { name: /^Segunda, 12 de outubro/ }).click();
    await expect(page).toHaveURL(/\/dia\/2026-10-12\?origem=historico$/);
    await page.getByRole('button', { name: 'Concluir' }).click();
    await expect(page).toHaveURL(/\/hoje$/);

    await page.getByRole('link', { name: 'Ver histórico' }).click();
    await expect(page).toHaveURL(/\/historico$/);
    await expect(titulos).toHaveCount(4);
    await expect(titulos.first()).toHaveText('12–18 out · esta semana');
    await expect(titulos.first()).toBeInViewport();
    await expect(page.locator('#dia-2026-10-12')).not.toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('primeiro dia: "Dia anterior" desativado; hoje: "Próximo dia" desativado', async ({ page }) => {
    await semearTresSemanas(page);
    await page.goto('./dia/2026-09-28?origem=historico');
    await expect(fimDaPagina(page).getByRole('button', { name: 'Dia anterior' })).toBeDisabled();
    await expect(seletor(page).getByRole('button', { name: 'Dia anterior' })).toBeDisabled();
    await page.goto('./dia/2026-10-18?origem=historico');
    await expect(fimDaPagina(page).getByRole('button', { name: 'Próximo dia' })).toBeDisabled();
    await expect(seletor(page).getByRole('button', { name: 'Próximo dia' })).toBeDisabled();
  });
});

test('reler pelo Histórico um dia antigo com "Me matar" 4 mostra o apoio com o texto de releitura e o CVV no fim', async ({
  page,
}) => {
  await semear(page, {
    registros: [
      { data: '2026-10-06', nome: 'Me matar', intensidade: 4, seguiu: false },
      { data: '2026-10-06', nome: 'Me ferir', intensidade: 1, seguiu: false },
    ],
  });
  await page.goto('./historico');
  await page.getByRole('link', { name: /^Terça, 6 de outubro/ }).click();
  await expect(page).toHaveURL(/\/dia\/2026-10-06\?origem=historico$/);

  const destaque = page.locator('cd-apoio-destaque');
  await expect(destaque).toBeVisible();
  await expect(destaque).toContainText('Reler dias difíceis pode mexer com a gente.');
  await expect(destaque).toContainText('Ligue para o CVV no 188 (24h, gratuito) ou fale com seu terapeuta.');
  await expect(destaque.getByRole('link', { name: 'Ligar para o 188' })).toBeVisible();
  // Logo abaixo da linha "Me matar", antes da próxima linha.
  const meMatar = await page.getByText('Me matar · agiu: Não').boundingBox();
  const caixa = await destaque.boundingBox();
  const meFerir = await page.getByText('Me ferir · agiu: Não').boundingBox();
  expect(caixa?.y ?? 0).toBeGreaterThan(meMatar?.y ?? Infinity);
  expect(caixa?.y ?? Infinity).toBeLessThan(meFerir?.y ?? 0);

  const cvv = page.getByRole('link', { name: 'Precisa de apoio agora? CVV 188' });
  await cvv.scrollIntoViewIfNeeded();
  await expect(cvv).toBeVisible();
  await verificarAcessibilidade(page);

  // Um dia sem registro, em leitura, também termina com o CVV.
  await page.getByRole('group', { name: 'Outros dias' }).getByRole('button', { name: 'Próximo dia' }).click();
  await expect(page.getByText('Sem registro neste dia.')).toBeVisible();
  await expect(page.locator('cd-apoio-destaque')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Precisa de apoio agora? CVV 188' })).toBeVisible();
});

test.describe('Hoje e o lembrete de backup', () => {
  test('Hoje → "Ver histórico" abre o Histórico com a semana atual no topo e a aba Semana ativa (1 toque)', async ({
    page,
  }) => {
    await semearTresSemanas(page);
    await page.goto('./hoje');
    const ver = page.getByRole('link', { name: 'Ver histórico' });
    await expect(ver).toBeVisible();
    // Dentro do cartão da semana, abaixo do resumo.
    await expect(
      page.getByRole('region', { name: /^Semana de / }).getByRole('link', { name: 'Ver histórico' }),
    ).toBeVisible();
    await verificarAcessibilidade(page);

    await ver.click();
    await expect(page).toHaveURL(/\/historico$/);
    await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText('12–18 out · esta semana');
    await expect(page.getByRole('link', { name: 'Semana', exact: true })).toHaveAttribute('aria-current', 'page');
  });

  test('backup pendente: o cartão aparece no fim do Histórico, igual ao de Hoje, e "Fazer backup agora" baixa o arquivo', async ({
    page,
  }) => {
    await semearTresSemanas(page);
    await page.goto('./hoje');
    const cartaoHoje = page.getByRole('region', { name: 'Faça um backup' });
    await expect(cartaoHoje).toBeVisible();
    const textoCartao =
      'Faça um backup Você ainda não fez nenhum backup. Seus registros ficam só neste celular: se ele for trocado ou perdido, o backup é o que permite recuperar tudo. Fazer backup agora';
    await expect(cartaoHoje).toHaveText(textoCartao);

    await page.goto('./historico');
    const cartao = page.getByRole('region', { name: 'Faça um backup' });
    await expect(cartao).toBeVisible();
    await expect(cartao).toHaveText(textoCartao);
    // Depois de "Começo do seu diário" e antes do CVV.
    const comeco = await page.getByText('Começo do seu diário: 28 set 2026.').boundingBox();
    const caixa = await cartao.boundingBox();
    const cvv = await page
      .getByRole('link', { name: /CVV 188/ })
      .last()
      .boundingBox();
    expect(caixa?.y ?? 0).toBeGreaterThan(comeco?.y ?? Infinity);
    expect(caixa?.y ?? Infinity).toBeLessThan(cvv?.y ?? 0);
    await verificarAcessibilidade(page);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      cartao.getByRole('button', { name: 'Fazer backup agora' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('cartao-diario-backup-2026-10-18.json');
    await expect(page.getByText('Backup salvo.')).toBeVisible();

    // Em dia: some das duas telas.
    await expect(page.getByRole('region', { name: 'Faça um backup' })).toHaveCount(0);
    await page.goto('./hoje');
    await expect(page.getByRole('heading', { name: 'Olá, Ana' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Faça um backup' })).toHaveCount(0);
  });

  test('com mais semanas para carregar, o lembrete só aparece ao chegar ao fim', async ({ page }) => {
    const registros: RegistroSemeado[] = [];
    for (let i = 0; i < 6; i++) {
      const data = new Date(Date.UTC(2026, 9, 12) - i * 7 * 86_400_000).toISOString().slice(0, 10);
      registros.push({ data, nome: 'Me ferir', intensidade: 1, seguiu: false });
    }
    await semear(page, { registros });
    await page.goto('./historico');
    await expect(page.locator('section.semana h2')).toHaveCount(4);
    await expect(page.getByRole('region', { name: 'Faça um backup' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Mostrar semanas anteriores' }).click();
    await expect(page.getByText(/^Começo do seu diário:/)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Faça um backup' })).toBeVisible();
  });
});
