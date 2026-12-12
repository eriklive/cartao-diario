import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, UrlTree, convertToParamMap, provideRouter } from '@angular/router';
import { CartaoRepository } from './dados/cartao-repository';
import { CartaoStore } from './dados/cartao-store';
import { BancoCartao, IndexedDbCartaoRepository } from './dados/indexeddb-cartao-repository';
import { diaPodeAbrir, exigeDiaValido } from './guardas';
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

describe('diaPodeAbrir', () => {
  const PRIMEIRO = '2026-09-01';

  it('data inválida, inexistente ou futura não abre', () => {
    expect(diaPodeAbrir('ontem', HOJE, PRIMEIRO)).toBe(false);
    expect(diaPodeAbrir('2026-13-01', HOJE, PRIMEIRO)).toBe(false);
    expect(diaPodeAbrir('2026-02-30', HOJE, PRIMEIRO)).toBe(false);
    expect(diaPodeAbrir('2026-10-19', HOJE, PRIMEIRO)).toBe(false);
  });

  it('janela de edição abre (mesmo antes do começo); fora dela, só a partir do começo do diário', () => {
    expect(diaPodeAbrir(HOJE, HOJE, HOJE)).toBe(true);
    expect(diaPodeAbrir('2026-10-12', HOJE, HOJE)).toBe(true);
    expect(diaPodeAbrir('2026-10-11', HOJE, HOJE)).toBe(false);
    expect(diaPodeAbrir('2026-10-11', HOJE, PRIMEIRO)).toBe(true);
    expect(diaPodeAbrir(PRIMEIRO, HOJE, PRIMEIRO)).toBe(true);
    expect(diaPodeAbrir('2026-08-31', HOJE, PRIMEIRO)).toBe(false);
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
    return resultado instanceof UrlTree ? router.serializeUrl(resultado) : resultado;
  }

  it('edição e leitura abrem a página', async () => {
    expect(await guarda('2026-10-15')).toBe(true);
    expect(await guarda('2026-10-05')).toBe(true);
    expect(await guarda('2026-10-01')).toBe(true);
  });

  it('inválida, futura e antes do começo do diário vão para Hoje', async () => {
    expect(await guarda('xx')).toBe('/hoje');
    expect(await guarda('2026-10-19')).toBe('/hoje');
    expect(await guarda('2026-09-30')).toBe('/hoje');
  });
});
