import { TestBed } from '@angular/core/testing';
import { TecladoPin } from './teclado-pin';

function achar<T extends Element>(raiz: ParentNode, seletor: string): T {
  const el = raiz.querySelector<T>(seletor);
  if (!el) throw new Error(`Não achei ${seletor}`);
  return el;
}

async function montar(entradas: { desabilitado?: boolean; erro?: string | null; autocomplete?: string } = {}) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(TecladoPin);
  for (const [nome, valor] of Object.entries(entradas)) fixture.componentRef.setInput(nome, valor);
  fixture.componentRef.setInput('descritoPor', 'regra');
  let envios = 0;
  fixture.componentInstance.enviar.subscribe(() => envios++);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const campo = () => achar<HTMLInputElement>(el, 'input');
  const tecla = (nome: string) => {
    const b = [...el.querySelectorAll<HTMLButtonElement>('.teclado button')].find(
      (t) => (t.getAttribute('aria-label') ?? t.textContent?.trim()) === nome,
    );
    if (!b) throw new Error(`Sem a tecla ${nome}`);
    return b;
  };
  const olho = () => achar<HTMLButtonElement>(el, 'button.olho');
  const contagem = () => achar(el, '.contagem').textContent?.trim();
  const aviso = () => achar(el, '.aviso').textContent?.trim();
  const tocar = async (...nomes: string[]) => {
    for (const n of nomes) tecla(n).click();
    await fixture.whenStable();
  };
  const colar = async (texto: string) => {
    campo().value = texto;
    campo().dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  return { fixture, el, campo, tecla, olho, contagem, aviso, tocar, colar, envios: () => envios };
}

describe('cd-teclado-pin', () => {
  it('tocar 4, 8, 2 preenche "482" e conta "3 números"', async () => {
    const { fixture, campo, contagem, tocar, el } = await montar();
    expect(el.querySelectorAll('.circulo')).toHaveLength(6);
    await tocar('4');
    expect(contagem()).toBe('1 número');
    await tocar('8', '2');
    expect(fixture.componentInstance.valor()).toBe('482');
    expect(campo().value).toBe('482');
    expect(contagem()).toBe('3 números');
    expect(el.querySelectorAll('.circulo--cheio')).toHaveLength(3);
    expect(el.querySelector('.contagem')?.getAttribute('aria-live')).toBe('polite');
  });

  it('apagar tira o último número', async () => {
    const { fixture, tocar } = await montar();
    await tocar('1', '9', 'Apagar último número');
    expect(fixture.componentInstance.valor()).toBe('1');
  });

  it('colar "12 34-56" vira "123456"', async () => {
    const { fixture, campo, colar } = await montar();
    await colar('12 34-56');
    expect(fixture.componentInstance.valor()).toBe('123456');
    expect(campo().value).toBe('123456');
  });

  it('o 13º número não entra e anuncia "Máximo de 12 números."', async () => {
    const { fixture, el, tocar, aviso, colar } = await montar();
    await tocar(...'482915730264'.split(''));
    expect(fixture.componentInstance.valor()).toBe('482915730264');
    expect(el.querySelectorAll('.circulo')).toHaveLength(12);
    expect(aviso()).toBe('');
    await tocar('1');
    expect(fixture.componentInstance.valor()).toBe('482915730264');
    expect(aviso()).toBe('Máximo de 12 números.');
    expect(el.querySelector('.aviso')?.getAttribute('aria-live')).toBe('polite');
    await tocar('Apagar último número');
    expect(aviso()).toBe('');
    await colar('48291573026499');
    expect(fixture.componentInstance.valor()).toBe('482915730264');
    expect(aviso()).toBe('Máximo de 12 números.');
  });

  it('Enter emite enviar uma vez; 6 números sem Enter não emitem nada', async () => {
    const { campo, tocar, envios } = await montar();
    await tocar(...'482915'.split(''));
    expect(envios()).toBe(0);
    campo().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(envios()).toBe(1);
  });

  it('desabilitado: teclas, olho e campo não aceitam entrada', async () => {
    const { fixture, campo, tecla, olho, tocar, envios } = await montar({ desabilitado: true });
    expect(campo().disabled).toBe(true);
    expect(tecla('1').disabled).toBe(true);
    expect(tecla('Apagar último número').disabled).toBe(true);
    expect(olho().disabled).toBe(true);
    await tocar('1');
    campo().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(fixture.componentInstance.valor()).toBe('');
    expect(envios()).toBe(0);
  });

  it('rótulos acessíveis', async () => {
    const { el, campo, tecla } = await montar({ autocomplete: 'new-password' });
    expect(campo().getAttribute('type')).toBe('password');
    expect(campo().getAttribute('inputmode')).toBe('none');
    expect(campo().getAttribute('aria-label')).toBe('PIN');
    expect(campo().getAttribute('autocomplete')).toBe('new-password');
    expect(campo().getAttribute('aria-describedby')).toBe('regra');
    const grupo = el.querySelector('[role="group"]');
    expect(grupo?.getAttribute('aria-label')).toBe('Teclado numérico');
    expect(
      [...achar(el, '[role="group"]').querySelectorAll('button')].map(
        (b) => b.getAttribute('aria-label') ?? b.textContent?.trim(),
      ),
    ).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'Apagar último número']);
    expect(tecla('5').type).toBe('button');
    expect([...el.querySelectorAll('.circulo')].every((c) => c.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('olho alterna aria-pressed e o tipo do campo; Enter e limpar() voltam a esconder', async () => {
    const { fixture, campo, olho, tocar, el } = await montar();
    expect(olho().getAttribute('aria-label')).toBe('Mostrar PIN');
    expect(olho().getAttribute('aria-pressed')).toBe('false');
    await tocar('4', '8');
    olho().click();
    await fixture.whenStable();
    expect(olho().getAttribute('aria-pressed')).toBe('true');
    expect(olho().getAttribute('title')).toBe('Esconder PIN');
    expect(campo().getAttribute('type')).toBe('text');
    expect(el.querySelector('.circulo--cheio')?.textContent?.trim()).toBe('4');

    campo().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect(olho().getAttribute('aria-pressed')).toBe('false');
    expect(campo().getAttribute('type')).toBe('password');

    olho().click();
    fixture.componentInstance.limpar();
    await fixture.whenStable();
    expect(olho().getAttribute('aria-pressed')).toBe('false');
    expect(fixture.componentInstance.valor()).toBe('');
    expect(campo().value).toBe('');
  });

  it('erro em role="alert", ligado ao campo, e treme', async () => {
    const { fixture, el, campo } = await montar();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    fixture.componentRef.setInput('erro', 'PIN incorreto.');
    await fixture.whenStable();
    const alerta = achar(el, '[role="alert"]');
    expect(alerta.textContent?.trim()).toBe('PIN incorreto.');
    expect(campo().getAttribute('aria-describedby')).toBe(`regra ${alerta.id}`);
    expect(campo().getAttribute('aria-invalid')).toBe('true');
    expect(el.querySelector('.campo')?.classList.contains('tremendo')).toBe(true);
  });

  it('focar() põe o foco no campo', async () => {
    const { fixture, campo } = await montar();
    fixture.componentInstance.focar();
    expect(document.activeElement).toBe(campo());
  });
});
