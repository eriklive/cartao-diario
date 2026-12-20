import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MODULOS_HABILIDADES, explicacaoHabilidade } from '@cartao/shared/models';
import { HabilidadesPagina, montarGuia } from './habilidades';

async function montar() {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(HabilidadesPagina);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const sanfona = (nome: string) => {
    const b = [...el.querySelectorAll<HTMLButtonElement>('.sanfona__botao')].find(
      (x) => x.textContent?.trim() === nome,
    );
    if (!b) throw new Error(`sanfona ${nome} não encontrada`);
    return b;
  };
  return { fixture, el, sanfona };
}

describe('Guia de habilidades', () => {
  it('monta os módulos na ordem do catálogo, só com as habilidades que têm explicação', () => {
    const guia = montarGuia();
    expect(guia.map((m) => m.id)).toEqual(MODULOS_HABILIDADES.map((m) => m.id));
    for (const m of guia) {
      const doCatalogo = MODULOS_HABILIDADES.find((x) => x.id === m.id)?.habilidades ?? [];
      const esperadas = doCatalogo.filter((h) => !!explicacaoHabilidade(h.id));
      const noGuia = [...m.habilidades, ...m.subsecoes.flatMap((s) => s.habilidades)];
      expect(noGuia.map((h) => h.id).sort()).toEqual(esperadas.map((h) => h.id).sort());
      // Mesma ordem do catálogo dentro de cada parte.
      expect(m.habilidades.map((h) => h.id)).toEqual(esperadas.filter((h) => !h.subsecao).map((h) => h.id));
      expect(noGuia.some((h) => h.nome === 'Outra')).toBe(false);
      expect(m.frase).toBeTruthy();
    }
    const interpessoal = guia.find((m) => m.id === 'interpessoal');
    expect(interpessoal?.subsecoes.map((s) => s.nome)).toEqual(['Caminho do Meio']);
    expect(interpessoal?.subsecoes[0].frase).toBeTruthy();
  });

  it('renderiza h2 por módulo, h3 por habilidade, h4 em Caminho do Meio, aviso e fonte, sem "Outra"', async () => {
    const { el } = await montar();
    const guia = montarGuia();
    expect([...el.querySelectorAll('.guia h2')].map((h) => h.textContent?.trim())).toEqual(guia.map((m) => m.nome));
    const total = guia.reduce((n, m) => n + m.habilidades.length, 0);
    const doMeio = guia.reduce((n, m) => n + m.subsecoes.reduce((k, s) => k + s.habilidades.length, 0), 0);
    expect(el.querySelectorAll('h3.sanfona__titulo')).toHaveLength(total);
    expect(el.querySelectorAll('h4.sanfona__titulo')).toHaveLength(doMeio);
    expect(doMeio).toBeGreaterThan(0);
    expect(el.querySelector('h3.subsecao__titulo')?.textContent?.trim()).toBe('Caminho do Meio');
    expect(el.textContent).toContain('Estes textos ajudam a lembrar. Não substituem o que você aprende na terapia.');
    expect(el.querySelector('.fonte i')?.textContent).toBe('Treinamento de habilidades em DBT');
    expect([...el.querySelectorAll('.sanfona__botao')].some((b) => b.textContent?.trim() === 'Outra')).toBe(false);
    expect(el.querySelectorAll('[aria-expanded="true"]')).toHaveLength(0);
  });

  it('abre várias sanfonas ao mesmo tempo e fecha ao tocar de novo', async () => {
    const { fixture, el, sanfona } = await montar();
    sanfona('Ação oposta').click();
    await fixture.whenStable();
    sanfona('TIP').click();
    await fixture.whenStable();
    expect(sanfona('Ação oposta').getAttribute('aria-expanded')).toBe('true');
    expect(sanfona('TIP').getAttribute('aria-expanded')).toBe('true');
    const corpo = el.querySelector<HTMLElement>(`#${sanfona('TIP').getAttribute('aria-controls')}`);
    expect(corpo?.hidden).toBe(false);
    expect(corpo?.textContent).toContain('Cuide da sua saúde');
    expect(corpo?.querySelector('h2, h3, h4')).toBeNull();

    sanfona('TIP').click();
    await fixture.whenStable();
    expect(sanfona('TIP').getAttribute('aria-expanded')).toBe('false');
    expect(corpo?.hidden).toBe(true);
    expect(sanfona('Ação oposta').getAttribute('aria-expanded')).toBe('true');
  });

  it('siglas ganham lang="en" no nome da sanfona', async () => {
    const { sanfona } = await montar();
    expect(sanfona('TIP').querySelector('[lang="en"]')?.textContent).toBe('TIP');
  });
});
