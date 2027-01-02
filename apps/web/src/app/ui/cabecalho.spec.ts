import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Cabecalho } from './cabecalho';

@Component({
  imports: [Cabecalho],
  template: `
    <cd-cabecalho titulo="Olá, Fernanda" voltarPara="/terapeuta" [selo]="selo()">
      Subtítulo
      @if (comAcao()) {
        <button cdAcoes type="button" class="cd-botao-icone" aria-label="Bloquear agora">x</button>
      }
    </cd-cabecalho>
  `,
})
class Hospedeiro {
  readonly selo = input<string | null>(null);
  readonly comAcao = input(false);
}

async function montar(entradas: { selo?: string | null; comAcao?: boolean } = {}) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Hospedeiro);
  for (const [nome, valor] of Object.entries(entradas)) fixture.componentRef.setInput(nome, valor);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('cd-cabecalho', () => {
  it('sem selo nem ações, fica como antes: voltar, título e subtítulo', async () => {
    const el = await montar();
    expect(el.querySelector('.selo')).toBeNull();
    expect(el.querySelector('.acoes')?.children).toHaveLength(0);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Olá, Fernanda');
    expect(el.querySelector('.cd-subtitulo')?.textContent?.trim()).toBe('Subtítulo');
    expect(el.querySelectorAll('a, button')).toHaveLength(1);
  });

  it('com selo, mostra o selo com cadeado decorativo acima do título', async () => {
    const el = await montar({ selo: 'Modo terapeuta' });
    const selo = el.querySelector('.selo');
    expect(selo?.textContent?.trim()).toBe('Modo terapeuta');
    expect(selo?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    const textos = el.querySelector('.textos');
    expect(textos?.firstElementChild).toBe(selo);
    expect(selo?.compareDocumentPosition(el.querySelector('h1') as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('com ação, o botão vai para a direita e vem depois do voltar no foco', async () => {
    const el = await montar({ selo: 'Modo terapeuta', comAcao: true });
    const acao = el.querySelector('.acoes > button');
    expect(acao?.getAttribute('aria-label')).toBe('Bloquear agora');
    expect(el.querySelector('.cd-subtitulo button')).toBeNull();
    const focaveis = [...el.querySelectorAll('a, button')];
    expect(focaveis.map((f) => f.getAttribute('aria-label'))).toEqual(['Voltar', 'Bloquear agora']);
  });
});
