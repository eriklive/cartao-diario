import { TestBed } from '@angular/core/testing';
import { EscalaUso } from './escala-uso';

async function montar(valor: number | null) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(EscalaUso);
  fixture.componentRef.setInput('valor', valor);
  fixture.componentRef.setInput('rotuladoPor', 'titulo');
  fixture.componentRef.setInput('descritoPor', 'ajuda');
  const respostas: (number | null)[] = [];
  fixture.componentInstance.responder.subscribe((v) => respostas.push(v));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const opcoes = () => [...el.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
  const limpar = () =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === 'Limpar resposta');
  return { fixture, el, respostas, opcoes, limpar };
}

describe('cd-escala-uso', () => {
  it('sem resposta: 8 opções "{n} · {rótulo}" num radiogroup, nenhuma marcada, sem "Limpar"', async () => {
    const { el, opcoes, limpar } = await montar(null);
    const grupo = el.querySelector('[role="radiogroup"]');
    expect(grupo?.getAttribute('aria-labelledby')).toBe('titulo');
    expect(grupo?.getAttribute('aria-describedby')).toBe('ajuda');
    expect(opcoes().map((o) => o.textContent?.trim())).toEqual([
      '0 · Não pensei',
      '1 · Pensei, não usei, não quis usar',
      '2 · Pensei, não usei, mas gostaria',
      '3 · Tentei, mas não consegui usar',
      '4 · Tentei, usei, mas não funcionou',
      '5 · Tentei, usei, ajudaram',
      '6 · Usei automaticamente, não ajudou',
      '7 · Usei automaticamente, ajudou',
    ]);
    expect(opcoes().every((o) => o.getAttribute('aria-checked') === 'false')).toBe(true);
    expect(el.textContent).toContain('Sem resposta');
    expect(limpar()).toBeUndefined();
  });

  it('com resposta, marca a opção, mostra a resposta e não desmarca ao tocar de novo', async () => {
    const { el, opcoes, respostas } = await montar(5);
    expect(opcoes()[5].getAttribute('aria-checked')).toBe('true');
    expect(opcoes()[5].querySelector('cd-icone')).not.toBeNull();
    expect(el.textContent).toContain('Resposta: 5 · Tentei, usei, ajudaram');
    opcoes()[5].click();
    expect(respostas).toEqual([]);
    opcoes()[0].click();
    expect(respostas).toEqual([0]);
  });

  it('"Limpar resposta" fica fora do grupo e responde null', async () => {
    const { el, limpar, respostas } = await montar(0);
    expect(el.textContent).toContain('Resposta: 0 · Não pensei');
    expect(limpar()?.closest('[role="radiogroup"]')).toBeNull();
    limpar()?.click();
    expect(respostas).toEqual([null]);
  });
});
