import { expect, test } from '@playwright/test';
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

test('o formulário segue as regras do cartão e o resumo aparece na lista', async ({ page }) => {
  await page.getByRole('link', { name: 'Abrir registro do dia' }).click();
  await expect(page).toHaveURL(/\/dia\/2026-10-18$/);
  await expect(page.getByRole('heading', { name: 'Como foi hoje?' })).toBeVisible();
  await verificarAcessibilidade(page);

  await page.getByRole('button', { name: 'Marcar Me ferir' }).click();
  await expect(page.getByRole('heading', { name: 'Me ferir' })).toBeVisible();
  // Intensidade 0: sem "Seguiu?". H e habilidades não ficam mais no formulário (são do dia).
  await expect(page.getByText('Você seguiu o impulso?')).toBeHidden();
  await expect(page.getByText('Uso de habilidades')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Mente Sábia' })).toBeHidden();

  await page.getByRole('button', { name: '3', exact: true }).click();
  await expect(page.getByText('Você seguiu o impulso?')).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mente Sábia' })).toBeHidden();
  await verificarAcessibilidade(page);
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();

  await expect(page.getByText('Impulso 3 · não seguiu', { exact: true })).toBeVisible();
  await expect(page.getByText('1 marcado')).toBeVisible();

  // Editar mantém as respostas.
  await page.getByRole('button', { name: 'Editar resposta de Me ferir' }).click();
  await expect(page.getByRole('button', { name: '3', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Voltar à lista sem salvar' }).click();

  // Desmarcar pede confirmação e zera o item.
  await page.getByRole('button', { name: 'Desmarcar Me ferir' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Desmarcar Me ferir?' });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: 'Manter' }).click();
  await expect(page.getByText('1 marcado')).toBeVisible();
  await page.getByRole('button', { name: 'Desmarcar Me ferir' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Desmarcar' }).click();
  await expect(page.getByText('0 marcados')).toBeVisible();
  await expect(page.getByText('Não registrado · conta como 0')).toHaveCount(4);
});

test('"Me matar" com intensidade alta mostra o apoio no formulário e em Hoje', async ({ page }) => {
  await page.goto('./dia/2026-10-18');
  await page.getByRole('button', { name: 'Marcar Me matar' }).click();
  await page.getByRole('button', { name: '3', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Ligar para o 188' })).toBeHidden();
  await page.getByRole('button', { name: '4', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Ligar para o 188' })).toHaveAttribute('href', 'tel:188');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await page.getByRole('button', { name: 'Concluir' }).click();
  await expect(page).toHaveURL(/\/hoje$/);
  await expect(page.getByText('Você não precisa passar por isso sozinho(a).')).toBeVisible();
});

test('dá para voltar até 6 dias, não para o futuro, e Concluir conta o dia', async ({ page }) => {
  await page.goto('./dia/2026-10-18');
  await expect(page.getByRole('button', { name: 'Próximo dia' })).toBeDisabled();
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Dia anterior' }).click();
  await expect(page.getByText('Segunda, 12 out')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Como foi na segunda?' })).toBeVisible();
  await expect(page.getByText('Você está editando um dia anterior.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dia anterior' })).toBeDisabled();

  await page.goto('./dia/2026-10-11');
  await expect(page).toHaveURL(/\/dia\/2026-10-18$/);
  await page.goto('./dia/2026-10-19');
  await expect(page).toHaveURL(/\/dia\/2026-10-18$/);

  // Dia sem nada marcado também conta, se a pessoa concluir.
  await page.goto('./dia/2026-10-17');
  await page.getByRole('button', { name: 'Concluir' }).click();
  await expect(page.getByText('Sábado, 17 out registrado.')).toBeVisible();
  await expect(page.getByText('1 de 1 dia preenchido')).toBeVisible();
  await expect(page.getByRole('link', { name: /Sábado, 17 out: preenchido/ })).toBeVisible();
});

test('novo comportamento-alvo criado no dia aparece a partir daquele dia', async ({ page }) => {
  await page.goto('./dia/2026-10-17');
  await page.getByRole('link', { name: 'Novo comportamento-alvo' }).click();
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toBeDisabled();
  await page.getByLabel('Novo comportamento-alvo').fill('Gastar demais');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Já existe um comportamento com esse nome')).toBeVisible();
  await page.getByLabel('Novo comportamento-alvo').fill('Isolar-me');
  await page.getByRole('button', { name: '2', exact: true }).click();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();

  await expect(page).toHaveURL(/\/dia\/2026-10-17$/);
  await expect(page.getByRole('button', { name: 'Desmarcar Isolar-me' })).toBeVisible();
  await page.getByRole('button', { name: 'Dia anterior' }).click();
  await expect(page.getByText('Isolar-me')).toBeHidden();
  await page.getByRole('button', { name: 'Próximo dia' }).click();
  await page.getByRole('button', { name: 'Próximo dia' }).click();
  await expect(page.getByRole('button', { name: 'Marcar Isolar-me' })).toBeVisible();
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
  await expect(page.getByRole('link', { name: 'Revisar registro do dia' })).toBeVisible();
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
    await expect(page.getByText('0 marcados')).toBeVisible();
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
