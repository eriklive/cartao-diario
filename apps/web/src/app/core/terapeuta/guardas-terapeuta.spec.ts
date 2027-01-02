import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  RedirectCommand,
  Router,
  UrlTree,
  provideRouter,
  type ActivatedRouteSnapshot,
  type CanActivateFn,
  type RouterStateSnapshot,
} from '@angular/router';
import { exigeModoAtivo, exigeModoDesbloqueado, exigeModoInexistente, voltaValida } from './guardas-terapeuta';
import { SessaoTerapeuta, type EstadoSessao } from './sessao-terapeuta';

const bloquear = vi.fn();

async function rodar(guarda: CanActivateFn, estado: EstadoSessao, url = '/terapeuta') {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessaoTerapeuta, useValue: { estado: signal(estado), carregar: () => Promise.resolve(), bloquear } },
    ],
  });
  const router = TestBed.inject(Router);
  const resultado = await TestBed.runInInjectionContext(
    () => guarda({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot) as Promise<unknown>,
  );
  if (resultado instanceof RedirectCommand) {
    return {
      para: router.serializeUrl(resultado.redirectTo),
      substitui: resultado.navigationBehaviorOptions?.replaceUrl,
    };
  }
  return resultado instanceof UrlTree ? { para: router.serializeUrl(resultado) } : resultado;
}

describe('guardas do modo terapeuta', () => {
  it('sem o modo, vai para Hoje; "começar" só existe sem o modo', async () => {
    expect(await rodar(exigeModoAtivo, 'inexistente')).toEqual({ para: '/hoje' });
    expect(await rodar(exigeModoAtivo, 'bloqueado')).toBe(true);
    expect(await rodar(exigeModoDesbloqueado, 'inexistente')).toEqual({ para: '/hoje' });
    expect(await rodar(exigeModoInexistente, 'inexistente')).toBe(true);
    expect(await rodar(exigeModoInexistente, 'bloqueado')).toEqual({ para: '/terapeuta' });
  });

  it('entrar numa porta com o modo aberto bloqueia; bloqueado, não há o que fazer', async () => {
    bloquear.mockClear();
    expect(await rodar(exigeModoAtivo, 'bloqueado')).toBe(true);
    expect(bloquear).not.toHaveBeenCalled();
    expect(await rodar(exigeModoAtivo, 'desbloqueado')).toBe(true);
    expect(bloquear).toHaveBeenCalledExactlyOnceWith('ausencia');
  });

  it('bloqueado vai para a tela do PIN, substituindo a entrada e lembrando a volta', async () => {
    expect(await rodar(exigeModoDesbloqueado, 'bloqueado')).toEqual({
      para: '/terapeuta/desbloquear',
      substitui: true,
    });
    expect(await rodar(exigeModoDesbloqueado, 'bloqueado', '/terapeuta/ajustes?x=1')).toEqual({
      para: '/terapeuta/desbloquear?volta=%2Fterapeuta%2Fajustes%3Fx%3D1',
      substitui: true,
    });
    expect(await rodar(exigeModoDesbloqueado, 'desbloqueado', '/terapeuta/ajustes')).toBe(true);
  });

  it('a volta só aceita telas de dentro do modo que não sejam porta', () => {
    expect(voltaValida('/terapeuta/ajustes/bloqueio')).toBe('/terapeuta/ajustes/bloqueio');
    for (const ruim of [
      undefined,
      'https://exemplo.com',
      '/hoje',
      '//exemplo.com',
      '/terapeutax',
      '/terapeuta/',
      '/terapeuta/desbloquear',
      '/terapeuta/desbloquear?volta=/hoje',
      '/terapeuta/comecar',
      '/terapeuta/../hoje',
      ['/terapeuta/ajustes'],
    ]) {
      expect(voltaValida(ruim)).toBe('/terapeuta');
    }
  });
});
