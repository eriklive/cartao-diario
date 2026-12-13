import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, UrlTree, convertToParamMap, provideRouter } from '@angular/router';
import { CartaoRepository } from './dados/cartao-repository';
import { CartaoStore } from './dados/cartao-store';
import { BancoCartao, IndexedDbCartaoRepository } from './dados/indexeddb-cartao-repository';
import { Avisos } from '../ui/avisos';
import { desvioDoDia, exigeDiaValido } from './guardas';
import { Relogio } from './relogio';

const HOJE = '2026-10-18';

class RelogioFalso {
  readonly hoje = signal(HOJE);
  agora(): Date {
    return new Date('2026-10-18T21:00:00-03:00');
  }
  instante(): string {
    return this.agora().toISOString();
  }
}

describe('desvioDoDia (o que abre a página)', () => {
  const abre = (data: string, hoje: string, primeiro: string) => desvioDoDia(data, hoje, primeiro) === null;
  const PRIMEIRO = '2026-09-01';

  it('data inválida, inexistente ou futura não abre', () => {
    expect(abre('ontem', HOJE, PRIMEIRO)).toBe(false);
    expect(abre('2026-13-01', HOJE, PRIMEIRO)).toBe(false);
    expect(abre('2026-02-30', HOJE, PRIMEIRO)).toBe(false);
    expect(abre('2026-10-19', HOJE, PRIMEIRO)).toBe(false);
  });

  it('janela de edição abre (mesmo antes do começo); fora dela, só a partir do começo do diário', () => {
    expect(abre(HOJE, HOJE, HOJE)).toBe(true);
    expect(abre('2026-10-12', HOJE, HOJE)).toBe(true);
    expect(abre('2026-10-11', HOJE, HOJE)).toBe(false);
    expect(abre('2026-10-11', HOJE, PRIMEIRO)).toBe(true);
    expect(abre(PRIMEIRO, HOJE, PRIMEIRO)).toBe(true);
    expect(abre('2026-08-31', HOJE, PRIMEIRO)).toBe(false);
  });
});

describe('desvioDoDia', () => {
  it('dá o destino e o aviso de cada caso, e null para o que abre', () => {
    expect(desvioDoDia('2026-10-19', HOJE, '2026-09-01')?.destino).toBe('/hoje');
    expect(desvioDoDia('abc', HOJE, '2026-09-01')?.aviso).toBe('Não encontramos esse dia. Abrimos hoje.');
    expect(desvioDoDia('2026-08-31', HOJE, '2026-09-01')).toEqual({
      destino: '/historico',
      aviso: 'Seu diário começa em 1 set. Abrimos o histórico.',
    });
    expect(desvioDoDia('2026-10-12', HOJE, HOJE)).toBeNull();
  });
});

describe('exigeDiaValido', () => {
  let sequencia = 0;

  async function guarda(data: string) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: CartaoRepository,
          useValue: new IndexedDbCartaoRepository(new BancoCartao(`guarda-${++sequencia}`)),
        },
        { provide: Relogio, useClass: RelogioFalso },
      ],
    });
    const store = TestBed.inject(CartaoStore);
    await store.aguardarCarga();
    await store.concluirOnboarding({ nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } });
    // Um dia preenchido em 1º de outubro puxa o começo do diário para trás.
    await store.concluirDia('2026-10-01');
    const rota = { paramMap: convertToParamMap({ data }) } as ActivatedRouteSnapshot;
    const resultado = await TestBed.runInInjectionContext(() => exigeDiaValido(rota, {} as never));
    const router = TestBed.inject(Router);
    const avisos = TestBed.inject(Avisos)
      .lista()
      .map((a) => a.texto);
    return { destino: resultado instanceof UrlTree ? router.serializeUrl(resultado) : resultado, avisos };
  }

  it('edição abre a página, sem aviso', async () => {
    expect(await guarda('2026-10-15')).toEqual({ destino: true, avisos: [] });
  });

  it('leitura (dia antigo, até o começo do diário) abre a página, sem aviso', async () => {
    expect(await guarda('2026-10-05')).toEqual({ destino: true, avisos: [] });
    expect(await guarda('2026-10-01')).toEqual({ destino: true, avisos: [] });
  });

  it('futura vai para Hoje com "Esse dia ainda não chegou. Abrimos hoje."', async () => {
    expect(await guarda('2026-10-19')).toEqual({
      destino: '/hoje',
      avisos: ['Esse dia ainda não chegou. Abrimos hoje.'],
    });
  });

  it('inválida vai para Hoje com "Não encontramos esse dia. Abrimos hoje."', async () => {
    for (const data of ['xx', '2026-13-40', '2026-02-30']) {
      expect(await guarda(data)).toEqual({
        destino: '/hoje',
        avisos: ['Não encontramos esse dia. Abrimos hoje.'],
      });
    }
  });

  it('antes do começo do diário vai para o Histórico com a data do começo', async () => {
    expect(await guarda('2026-09-30')).toEqual({
      destino: '/historico',
      avisos: ['Seu diário começa em 1 out. Abrimos o histórico.'],
    });
  });
});
