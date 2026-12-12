import { expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/** Domingo, 18 de outubro de 2026, 21h em São Paulo. */
export const AGORA = new Date('2026-10-18T21:00:00-03:00');

export async function abrirNoDia(pagina: Page, caminho = './', agora = AGORA): Promise<void> {
  await pagina.clock.setFixedTime(agora);
  await pagina.goto(caminho);
}

/** Faz o primeiro acesso completo e para em Hoje. */
export async function configurar(pagina: Page, alvos: string[] = [], nome = 'Ana'): Promise<void> {
  await abrirNoDia(pagina);
  await pagina.waitForURL('**/boas-vindas');
  await pagina.getByLabel('Como quer ser chamado(a)?').fill(nome);
  await pagina.getByRole('button', { name: 'Continuar' }).click();
  for (const alvo of alvos) {
    await pagina.getByLabel('Novo comportamento-alvo').fill(alvo);
    await pagina.getByRole('button', { name: 'Adicionar' }).click();
  }
  await pagina.getByRole('button', { name: alvos.length ? 'Continuar' : 'Pular por enquanto' }).click();
  await pagina.getByRole('button', { name: 'Começar' }).click();
  await pagina.waitForURL('**/hoje');
  await expect(pagina.getByRole('heading', { name: `Olá, ${nome}` })).toBeVisible();
}

/**
 * Na página do dia aberta, marca o comportamento e responde na própria linha.
 * Sem `seguiu`, impulso acima de 0 responde "Não" (a linha fica completa).
 */
export async function responder(
  pagina: Page,
  item: string,
  r: { intensidade: number; seguiu?: boolean },
): Promise<void> {
  await pagina.getByRole('button', { name: `Marcar ${item}`, exact: true }).click();
  await pagina
    .getByRole('group', { name: `Impulso de ${item}, de 0 a 5` })
    .getByRole('button', { name: String(r.intensidade), exact: true })
    .click();
  if (r.intensidade > 0) {
    await pagina
      .getByRole('group', { name: `Você agiu no impulso de ${item}?` })
      .getByRole('button', { name: r.seguiu ? 'Sim' : 'Não', exact: true })
      .click();
  }
  const resumo = r.intensidade === 0 ? 'Impulso 0' : `Impulso ${r.intensidade} · agiu: ${r.seguiu ? 'Sim' : 'Não'}`;
  await expect(pagina.getByRole('button', { name: `Desmarcar ${item}`, exact: true })).toHaveAccessibleDescription(
    resumo,
  );
}

/** Na página do dia aberta, marca habilidades do dia (`[módulo, habilidade]`) e, se vier, a escala H (0–7). */
export async function marcarNoDia(pagina: Page, r: { habilidades?: [string, string][]; uso?: number }): Promise<void> {
  for (const [modulo, habilidade] of r.habilidades ?? []) {
    await pagina.getByRole('button', { name: new RegExp(`^${modulo}`) }).click();
    const chip = pagina.getByRole('button', { name: habilidade, exact: true });
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
  }
  if (r.uso !== undefined) {
    const opcao = pagina.getByRole('radio', { name: new RegExp(`^${r.uso} · `) });
    await opcao.click();
    await expect(opcao).toHaveAttribute('aria-checked', 'true');
  }
}

/** Falha em violações sérias ou críticas de acessibilidade (axe). */
export async function verificarAcessibilidade(pagina: Page): Promise<void> {
  // Folhas e avisos entram com animação de opacidade: o contraste só vale no fim dela.
  await pagina.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const resultado = await new AxeBuilder({ page: pagina }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const graves = resultado.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(graves.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

export interface RegistroSemeado {
  data: string;
  /** Nome do comportamento como aparece na tela (ex.: "Me ferir"). */
  nome: string;
  intensidade: number | null;
  seguiu: boolean | null;
}

export interface DiaSemeado {
  data: string;
  concluido?: boolean;
  usoHabilidade?: number | null;
  habilidades?: string[];
  anotacao?: string;
}

/**
 * Grava registros e dias direto no IndexedDB (como o app grava) e recarrega a
 * página. Serve para montar semanas ou anos de uso sem passar pela tela.
 */
export async function semear(
  pagina: Page,
  dados: { registros?: RegistroSemeado[]; dias?: DiaSemeado[] },
): Promise<void> {
  await pagina.evaluate(async ({ registros = [], dias = [] }) => {
    const db = await new Promise<IDBDatabase>((ok, falha) => {
      const req = indexedDB.open('cartao-diario');
      req.onsuccess = () => ok(req.result);
      req.onerror = () => falha(req.error);
    });
    const comportamentos = await new Promise<{ id: string; nome: string }[]>((ok) => {
      const req = db.transaction('comportamentos').objectStore('comportamentos').getAll();
      req.onsuccess = () => ok(req.result as { id: string; nome: string }[]);
    });
    const t = '2026-10-18T12:00:00.000Z';
    const tx = db.transaction(['registros', 'dias'], 'readwrite');
    for (const r of registros) {
      const comportamentoId = comportamentos.find((c) => c.nome === r.nome)?.id;
      if (!comportamentoId) throw new Error(`comportamento ${r.nome} não existe`);
      tx.objectStore('registros').put({
        data: r.data,
        comportamentoId,
        intensidade: r.intensidade,
        seguiu: r.seguiu,
        criadoEm: t,
        atualizadoEm: t,
      });
    }
    for (const d of dias) {
      tx.objectStore('dias').put({
        data: d.data,
        criadoEm: t,
        atualizadoEm: t,
        ...(d.concluido ? { concluidoEm: t } : {}),
        ...(d.usoHabilidade !== undefined ? { usoHabilidade: d.usoHabilidade } : {}),
        ...(d.habilidades ? { habilidades: d.habilidades } : {}),
        ...(d.anotacao !== undefined ? { anotacao: d.anotacao } : {}),
      });
    }
    await new Promise((ok, falha) => {
      tx.oncomplete = ok;
      tx.onerror = () => falha(tx.error);
    });
    db.close();
  }, dados);
  await pagina.reload();
}
