import { expect, test, type Page } from '@playwright/test';
import { abrirNoDia, configurar, verificarAcessibilidade } from './apoio';

const TELAS_PRINCIPAIS = [
  { caminho: './hoje', titulo: 'Olá, Ana' },
  { caminho: './semana', titulo: 'Fechar a semana' },
  { caminho: './historico', titulo: 'Histórico' },
  { caminho: './habilidades', titulo: 'Guia de habilidades' },
  { caminho: './exportar', titulo: 'Exportar' },
  { caminho: './ajustes', titulo: 'Ajustes' },
];

interface FundoDaTela {
  imagem: string;
  posicao: string;
  largura: number;
  altura: number;
  animacao: string;
  janela: { largura: number; altura: number };
}

/** Estilo calculado do `::before` do `<main>` (a camada da névoa). */
function fundoDaTela(pagina: Page): Promise<FundoDaTela> {
  return pagina.locator('main').evaluate((main) => {
    const c = getComputedStyle(main, '::before');
    return {
      imagem: c.backgroundImage,
      posicao: c.position,
      largura: parseFloat(c.width),
      altura: parseFloat(c.height),
      animacao: c.animationName,
      janela: { largura: window.innerWidth, altura: window.innerHeight },
    };
  });
}

/**
 * Textos que ficam direto sobre a névoa (nenhum ancestral até o `<main>` tem
 * fundo próprio) com contraste abaixo de AA contra o pior ponto do gradiente,
 * `--cd-i1` (#dce4f0). O axe não mede contraste sobre gradiente.
 */
function textosSemContrasteNaNevoa(pagina: Page): Promise<string[]> {
  return pagina.evaluate(() => {
    const rgb = (cor: string) => (cor.match(/[\d.]+/g) ?? []).map(Number);
    const luminancia = ([r, g, b]: number[]) => {
      const canal = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
    };
    const piorPonto = luminancia([0xdc, 0xe4, 0xf0]);
    const main = document.querySelector('main');
    if (!main) return ['sem <main>'];
    const problemas: string[] = [];
    const andar = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    for (let no = andar.nextNode(); no; no = andar.nextNode()) {
      const texto = no.textContent?.trim();
      const el = no.parentElement;
      if (!texto || !el || !el.checkVisibility()) continue;
      let temFundo = false;
      for (let a: Element | null = el; a && a !== main; a = a.parentElement) {
        const c = getComputedStyle(a);
        const [, , , alfa = 1] = rgb(c.backgroundColor);
        if (alfa > 0 || c.backgroundImage !== 'none') {
          temFundo = true;
          break;
        }
      }
      if (temFundo) continue;
      const estilo = getComputedStyle(el);
      const l = luminancia(rgb(estilo.color));
      const razao = (Math.max(l, piorPonto) + 0.05) / (Math.min(l, piorPonto) + 0.05);
      const tamanho = parseFloat(estilo.fontSize);
      const grande = tamanho >= 24 || (tamanho >= 18.66 && Number(estilo.fontWeight) >= 700);
      if (razao < (grande ? 3 : 4.5)) problemas.push(`${texto.slice(0, 40)} (${razao.toFixed(2)}:1)`);
    }
    return problemas;
  });
}

test('as boas-vindas continuam com o fundo sólido', async ({ page }) => {
  await abrirNoDia(page);
  await page.waitForURL('**/boas-vindas');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect((await fundoDaTela(page)).imagem).toBe('none');
});

test.describe('depois do primeiro acesso', () => {
  test.beforeEach(async ({ page }) => {
    await configurar(page, ['Gastar demais']);
  });

  test('as 6 telas principais têm a névoa de tokens cobrindo a janela, sem imagem nem animação, e passam no axe', async ({
    page,
  }) => {
    for (const { caminho, titulo } of TELAS_PRINCIPAIS) {
      await page.goto(caminho);
      await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
      const fundo = await fundoDaTela(page);
      expect(fundo.imagem, caminho).toContain('gradient(');
      expect(fundo.imagem, caminho).not.toContain('url(');
      expect(fundo.posicao, caminho).toBe('fixed');
      expect(fundo.largura, caminho).toBe(fundo.janela.largura);
      expect(fundo.altura, caminho).toBe(fundo.janela.altura);
      expect(fundo.animacao, caminho).toBe('none');
      expect(await textosSemContrasteNaNevoa(page), caminho).toEqual([]);
      await verificarAcessibilidade(page);
    }
  });

  test('a névoa cobre a janela inteira também numa tela larga, além da coluna do conteúdo', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./semana');
    await expect(page.getByRole('heading', { level: 1, name: 'Fechar a semana' })).toBeVisible();
    const fundo = await fundoDaTela(page);
    expect(fundo.largura).toBe(1280);
    expect(fundo.altura).toBe(800);
    // O conteúdo continua limitado a --cd-largura-max.
    expect((await page.locator('main').boundingBox())?.width).toBeLessThanOrEqual(480);
  });

  test('a página do dia e "Meus comportamentos" continuam com o fundo sólido', async ({ page }) => {
    for (const { caminho, titulo } of [
      { caminho: './dia/2026-10-17', titulo: undefined },
      { caminho: './ajustes/comportamentos', titulo: 'Meus comportamentos' },
    ]) {
      await page.goto(caminho);
      await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
      expect((await fundoDaTela(page)).imagem, caminho).toBe('none');
    }
  });

  test('em cores forçadas o fundo da Hoje vira cor sólida', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('./hoje');
    await expect(page.getByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeVisible();
    expect((await fundoDaTela(page)).imagem).toBe('none');
  });
});
