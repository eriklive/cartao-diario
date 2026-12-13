import { TestBed } from '@angular/core/testing';
import { ApoioDestaque } from './apoio';

async function montar(entradas: Record<string, unknown> = {}) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(ApoioDestaque);
  for (const [nome, valor] of Object.entries(entradas)) fixture.componentRef.setInput(nome, valor);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('ApoioDestaque', () => {
  it('sem título: abre com o texto de hoje, com o CVV e sem terapeuta se não houver telefone', async () => {
    const el = await montar();
    expect(el.querySelector('b')?.textContent?.trim()).toBe('Você não precisa passar por isso sozinho(a).');
    expect(el.textContent).toContain('Ligue para o CVV no 188 (24h, gratuito) ou fale com seu terapeuta.');
    expect([...el.querySelectorAll('a')].map((a) => a.textContent?.trim())).toEqual(['Ligar para o 188']);
  });

  it('com título: troca só a abertura; texto e botões continuam os mesmos', async () => {
    const el = await montar({
      titulo: 'Reler dias difíceis pode mexer com a gente.',
      telefoneTerapeuta: '11999990000',
    });
    expect(el.querySelector('b')?.textContent?.trim()).toBe('Reler dias difíceis pode mexer com a gente.');
    expect(el.textContent).toContain('Ligue para o CVV no 188 (24h, gratuito) ou fale com seu terapeuta.');
    expect([...el.querySelectorAll('a')].map((a) => [a.textContent?.trim(), a.getAttribute('href')])).toEqual([
      ['Ligar para o 188', 'tel:188'],
      ['Ligar para o terapeuta', 'tel:11999990000'],
    ]);
  });
});
