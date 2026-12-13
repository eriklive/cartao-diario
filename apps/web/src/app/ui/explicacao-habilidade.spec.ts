import { TestBed } from '@angular/core/testing';
import { AVISO_SAUDE_TIP, LINHA_SEGURANCA_CRISE } from '@cartao/shared/models';
import { ExplicacaoHabilidadeBloco, idTituloExplicacao } from './explicacao-habilidade';

async function montar(habilidadeId: string, extras: { nivelTitulo?: 2 | 3 | 4; mostrarCabecalho?: boolean } = {}) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(ExplicacaoHabilidadeBloco);
  fixture.componentRef.setInput('habilidadeId', habilidadeId);
  for (const [k, v] of Object.entries(extras)) fixture.componentRef.setInput(k, v);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const texto = () => el.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const rotulos = () => [...el.querySelectorAll('.cd-rotulo-secao')].map((r) => r.textContent?.trim());
  return { fixture, el, texto, rotulos };
}

const SEGURANCA = 'Se você está em perigo agora, o plano combinado na terapia e o CVV vêm primeiro.';

describe('cd-explicacao-habilidade', () => {
  it('Mente Sábia: módulo, título, "Para que serve" e "Quando usar", sem sigla, aviso de saúde nem CVV', async () => {
    const { el, texto, rotulos } = await montar('atencao-plena.mente-sabia');
    expect(el.querySelector('.modulo')?.textContent?.trim()).toBe('Atenção Plena');
    expect(el.querySelector('h2')?.textContent?.trim()).toBe('Mente Sábia');
    expect(rotulos()).toEqual(['Atenção Plena', 'Para que serve', 'Quando usar']);
    expect(texto()).not.toContain('O que quer dizer');
    expect(texto()).not.toContain('Cuide da sua saúde');
    expect(el.querySelector('cd-apoio-cvv')).toBeNull();
    expect(el.querySelector('a[href="tel:188"]')).toBeNull();
    // Rótulos dos blocos são texto, não títulos: só o nome é título.
    expect(el.querySelectorAll('h1, h2, h3, h4, h5, h6')).toHaveLength(1);
  });

  it('TIP: sigla, para que serve, quando usar, aviso de saúde com ícone e linha de segurança com o CVV, nesta ordem', async () => {
    const { el, texto } = await montar('tolerancia.tip');
    const t = texto();
    const ordem = [
      'O que quer dizer',
      'Para que serve',
      'Quando usar',
      'Cuide da sua saúde',
      SEGURANCA,
      'Precisa de apoio agora? CVV 188',
    ].map((trecho) => t.indexOf(trecho));
    expect(ordem.every((i) => i >= 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(LINHA_SEGURANCA_CRISE).toBe(SEGURANCA);

    const aviso = el.querySelector('.aviso-saude') as HTMLElement;
    expect(aviso.querySelector('cd-icone svg')).not.toBeNull();
    expect(aviso.textContent).toContain(AVISO_SAUDE_TIP.texto);
    // Tokens de alerta pela classe global (fundo --cd-alerta-fundo, texto --cd-alerta-texto), não só cor.
    expect(aviso.classList).toContain('cd-aviso--alerta');
    expect(el.querySelector('a[href="tel:188"]')).not.toBeNull();
  });

  it.each(['tolerancia.distraindo-se', 'tolerancia.autoacalmando-se', 'tolerancia.melhore-o-momento'])(
    '%s: linha de segurança e CVV, sem aviso de saúde',
    async (id) => {
      const { el, texto } = await montar(id);
      expect(texto()).toContain(SEGURANCA);
      expect(el.querySelector('a[href="tel:188"]')).not.toBeNull();
      expect(el.querySelector('.aviso-saude')).toBeNull();
      expect(texto()).not.toContain('Cuide da sua saúde');
    },
  );

  it('Validação: módulo com a subseção Caminho do Meio', async () => {
    const { el } = await montar('caminho-do-meio.validacao');
    expect(el.querySelector('.modulo')?.textContent?.trim()).toBe('Efetividade Interpessoal · Caminho do Meio');
  });

  it.each(['interpessoal.dear', 'atencao-plena.outra', 'nao.existe'])('%s: não renderiza nada', async (id) => {
    const { el } = await montar(id);
    expect(el.children).toHaveLength(0);
    expect(el.textContent?.trim()).toBe('');
  });

  it('sigla em inglês ganha lang="en" no nome; nome em português não', async () => {
    const tip = await montar('tolerancia.tip');
    expect(tip.el.querySelector('h2 [lang="en"]')?.textContent).toBe('TIP');
    const mente = await montar('atencao-plena.mente-sabia');
    expect(mente.el.querySelector('[lang]')).toBeNull();
  });

  it('título com id estável e seguro, focável por programa', async () => {
    const { el } = await montar('tolerancia.tip');
    const h2 = el.querySelector('h2') as HTMLElement;
    expect(h2.id).toBe('explicacao-titulo-tolerancia-tip');
    expect(idTituloExplicacao('tolerancia.tip')).toBe(h2.id);
    expect(idTituloExplicacao('a.b c"d')).toMatch(/^explicacao-titulo-[a-z0-9_-]+$/);
    expect(h2.getAttribute('tabindex')).toBe('-1');
  });

  it('nivelTitulo muda a tag do título', async () => {
    expect((await montar('tolerancia.tip', { nivelTitulo: 3 })).el.querySelector('h3')?.textContent?.trim()).toBe(
      'TIP',
    );
    const h4 = await montar('tolerancia.tip', { nivelTitulo: 4 });
    expect(h4.el.querySelector('h4')).not.toBeNull();
    expect(h4.el.querySelector('h2, h3')).toBeNull();
  });

  it('sem cabeçalho (guia): sem módulo nem título, com os blocos', async () => {
    const { el, rotulos } = await montar('tolerancia.tip', { mostrarCabecalho: false });
    expect(el.querySelector('h2, h3, h4, .modulo')).toBeNull();
    expect(rotulos()).toEqual(['O que quer dizer', 'Para que serve', 'Quando usar']);
    expect(el.querySelector('a[href="tel:188"]')).not.toBeNull();
  });
});
