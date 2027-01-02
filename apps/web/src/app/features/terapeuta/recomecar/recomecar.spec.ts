import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { Avisos } from '../../../ui/avisos';
import { RecomecarPagina, TEXTO_APAGAR_FALHOU, TEXTO_MODO_APAGADO, confirmaApagar } from './recomecar';

async function montar() {
  const sessao = { apagarModo: vi.fn<() => Promise<void>>().mockResolvedValue() };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: SessaoTerapeuta, useValue: sessao }],
  });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(RecomecarPagina);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const botao = () => el.querySelector('.cd-botao--perigo') as HTMLButtonElement;
  const escrever = async (texto: string) => {
    const campo = el.querySelector('input') as HTMLInputElement;
    campo.value = texto;
    campo.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const apagar = async () => {
    botao().click();
    await fixture.whenStable();
  };
  const avisos = () =>
    TestBed.inject(Avisos)
      .lista()
      .map((a) => a.texto);
  return { sessao, navegar, botao, escrever, apagar, avisos };
}

describe('recomeçar o modo', () => {
  it.each(['APAGAR', 'apagar', '  Apagar '])('aceita %j', (texto) => {
    expect(confirmaApagar(texto)).toBe(true);
  });

  it.each(['', 'APAGA', 'APAGAR TUDO', 'A PAGAR'])('recusa %j', (texto) => {
    expect(confirmaApagar(texto)).toBe(false);
  });

  it('só habilita com APAGAR; apaga e leva à criação de PIN com o aviso', async () => {
    const t = await montar();
    expect(t.botao().disabled).toBe(true);
    await t.escrever('apagar');
    expect(t.botao().disabled).toBe(false);
    await t.apagar();
    expect(t.sessao.apagarModo).toHaveBeenCalledOnce();
    expect(t.avisos()).toContain(TEXTO_MODO_APAGADO);
    expect(t.navegar).toHaveBeenCalledWith('/terapeuta/comecar?de=recomecar', { replaceUrl: true });
  });

  it('com erro, fica na tela e avisa', async () => {
    const t = await montar();
    t.sessao.apagarModo.mockRejectedValueOnce(new Error('bloqueado'));
    await t.escrever('APAGAR');
    await t.apagar();
    expect(t.avisos()).toEqual([TEXTO_APAGAR_FALHOU]);
    expect(t.navegar).not.toHaveBeenCalled();
    expect(t.botao().disabled).toBe(false);
  });
});
