import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BloqueioAutomatico } from '../../core/terapeuta/bloqueio-automatico';
import { SessaoTerapeuta, type EstadoSessao, type MotivoBloqueio } from '../../core/terapeuta/sessao-terapeuta';
import { LayoutTerapeuta } from './layout-terapeuta';

@Component({ template: 'tela' })
class Tela {}

async function montar(esperar?: () => Promise<boolean>) {
  const estado = signal<EstadoSessao>('desbloqueado');
  const sessao = {
    estado,
    bloquear: vi.fn((_: MotivoBloqueio) => estado.set('bloqueado')),
  };
  const bloqueio = { iniciar: vi.fn(), parar: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        {
          path: 'terapeuta',
          children: [
            { path: 'desbloquear', component: Tela },
            {
              path: '',
              component: LayoutTerapeuta,
              children: [
                { path: '', component: Tela },
                { path: 'lenta', component: Tela, canActivate: [() => esperar?.() ?? true] },
              ],
            },
          ],
        },
        { path: 'hoje', component: Tela },
      ]),
      { provide: SessaoTerapeuta, useValue: sessao },
      { provide: BloqueioAutomatico, useValue: bloqueio },
    ],
  });
  const harness = await RouterTestingHarness.create('/terapeuta');
  return { harness, sessao, bloqueio, router: TestBed.inject(Router) };
}

describe('LayoutTerapeuta', () => {
  it('liga o bloqueio automático; bloquear com uma tela aberta vai para o PIN', async () => {
    const t = await montar();
    expect(t.bloqueio.iniciar).toHaveBeenCalled();
    t.sessao.estado.set('bloqueado');
    await t.harness.fixture.whenStable();
    expect(t.router.url).toBe('/terapeuta/desbloquear');
    expect(t.bloqueio.parar).toHaveBeenCalled();
  });

  it('bloqueio durante uma navegação entre telas do modo não é esquecido', async () => {
    let liberar: (ok: boolean) => void = () => undefined;
    const t = await montar(() => new Promise((r) => (liberar = r)));
    const indo = t.router.navigateByUrl('/terapeuta/lenta');
    await new Promise((r) => setTimeout(r));
    t.sessao.estado.set('bloqueado');
    await new Promise((r) => setTimeout(r, 20));
    liberar(true);
    await indo;
    await vi.waitFor(() => expect(t.router.url).toBe('/terapeuta/desbloquear?volta=%2Fterapeuta%2Flenta'));
  });

  it('sair do modo para o diário bloqueia', async () => {
    const t = await montar();
    await t.router.navigateByUrl('/hoje');
    expect(t.sessao.bloquear).toHaveBeenCalledWith('diario');
    expect(t.router.url).toBe('/hoje');
  });
});
