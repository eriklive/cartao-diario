import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CartaoStore } from '../../../core/dados/cartao-store';
import { Relogio } from '../../../core/relogio';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { DesativarModoPagina, textoDoQueSeApaga } from './desativar';

async function montar(resultado: unknown, configurado = true) {
  const sessao = {
    estado: signal('desbloqueado'),
    tentativas: vi.fn(async () => ({ erros: 0 })),
    conferirPin: vi.fn(async () => resultado),
    apagarModo: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'terapeuta/ajustes/desativar', component: DesativarModoPagina },
        { path: '**', children: [] },
      ]),
      { provide: SessaoTerapeuta, useValue: sessao },
      { provide: CartaoStore, useValue: { configurado: signal(configurado) } },
      { provide: Relogio, useValue: { agora: () => new Date('2026-10-18T12:00:00Z') } },
    ],
  });
  const harness = await RouterTestingHarness.create('/terapeuta/ajustes/desativar');
  const tela = harness.routeNativeElement as HTMLElement;
  const estabilizar = async () => {
    await new Promise((ok) => setTimeout(ok));
    harness.fixture.detectChanges();
  };
  const clicar = async (texto: string) => {
    [...tela.querySelectorAll('button')].find((b) => b.textContent?.trim() === texto)?.click();
    await estabilizar();
  };
  const digitarPin = async () => {
    const campo = tela.querySelector('input') as HTMLInputElement;
    campo.value = '482915';
    campo.dispatchEvent(new Event('input'));
    await estabilizar();
    await clicar('Continuar');
  };
  return { tela, sessao, clicar, digitarPin, router: TestBed.inject(Router) };
}

describe('DesativarModoPagina', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
  });

  it('PIN errado conta a tentativa e não apaga', async () => {
    const t = await montar({ ok: false, motivo: 'pin', tentativas: { erros: 1 } });
    await t.digitarPin();
    expect(t.sessao.conferirPin).toHaveBeenCalledWith('482915');
    expect(t.tela.textContent).toContain('PIN incorreto');
    expect(t.tela.querySelector('dialog')?.open).toBeFalsy();
    expect(t.sessao.apagarModo).not.toHaveBeenCalled();
  });

  it('PIN certo pergunta antes; confirmar apaga e vai para Hoje', async () => {
    const t = await montar({ ok: true });
    await t.digitarPin();
    expect(t.tela.querySelector('dialog')?.open).toBe(true);
    expect(t.sessao.apagarModo).not.toHaveBeenCalled();
    await t.clicar('Desativar e apagar');
    expect(t.sessao.apagarModo).toHaveBeenCalled();
    expect(t.router.url).toBe('/hoje');
  });

  it('sem diário, vai para as Boas-vindas', async () => {
    const t = await montar({ ok: true }, false);
    await t.digitarPin();
    await t.clicar('Desativar e apagar');
    expect(t.router.url).toBe('/boas-vindas');
  });

  it('a contagem entra na pergunta', () => {
    expect(textoDoQueSeApaga(1)).toContain('os dados de 1 paciente: fichas e contatos.');
    expect(textoDoQueSeApaga(3)).toContain('os dados de 3 pacientes');
    expect(textoDoQueSeApaga(0)).not.toContain('paciente');
  });
});
