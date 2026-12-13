import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CartaoRepository } from '../core/dados/cartao-repository';
import { CartaoStore } from '../core/dados/cartao-store';
import { BancoCartao, IndexedDbCartaoRepository } from '../core/dados/indexeddb-cartao-repository';
import { Backups } from '../core/plataforma/backups';
import { Relogio } from '../core/relogio';
import { Avisos } from './avisos';
import { LembreteBackup, backupPendente } from './lembrete-backup';

const HOJE = '2026-10-18';

class RelogioFalso {
  readonly hoje = signal(HOJE);
  agora = () => new Date('2026-10-18T21:00:00-03:00');
  instante = () => this.agora().toISOString();
}

describe('backupPendente', () => {
  it('pendente sem nenhum backup', () => {
    expect(backupPendente(true, undefined, HOJE)).toBe('Você ainda não fez nenhum backup.');
  });

  it('pendente há 15 dias (a partir de 14)', () => {
    expect(backupPendente(true, '2026-10-03T12:00:00.000Z', HOJE)).toBe('Último backup há 15 dias.');
    expect(backupPendente(true, '2026-10-04T12:00:00.000Z', HOJE)).not.toBeNull();
  });

  it('em dia (menos de 14 dias) ou sem registros: nada', () => {
    expect(backupPendente(true, '2026-10-05T12:00:00.000Z', HOJE)).toBeNull();
    expect(backupPendente(true, '2026-10-18T12:00:00.000Z', HOJE)).toBeNull();
    expect(backupPendente(false, undefined, HOJE)).toBeNull();
  });
});

describe('LembreteBackup', () => {
  let sequencia = 0;

  async function montar(preparar: (store: CartaoStore) => Promise<void>) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CartaoRepository,
          useValue: new IndexedDbCartaoRepository(new BancoCartao(`lembrete-${++sequencia}`)),
        },
        { provide: Relogio, useClass: RelogioFalso },
      ],
    });
    const store = TestBed.inject(CartaoStore);
    await store.aguardarCarga();
    await store.concluirOnboarding({ nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } });
    await preparar(store);
    const fixture = TestBed.createComponent(LembreteBackup);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement, store };
  }

  const comRegistro = (store: CartaoStore) => store.concluirDia('2026-10-17');

  it('pendente: o cartão de Hoje, e "Fazer backup agora" salva o backup e avisa', async () => {
    const { el, fixture } = await montar(comRegistro);
    const salvar = vi.spyOn(TestBed.inject(Backups), 'salvar').mockResolvedValue('baixado');
    expect(el.querySelector('h2')?.textContent?.trim()).toBe('Faça um backup');
    expect(el.querySelector('p')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Você ainda não fez nenhum backup. Seus registros ficam só neste celular: se ele for trocado ou perdido, o backup é o que permite recuperar tudo.',
    );
    el.querySelector('button')?.click();
    await fixture.whenStable();
    expect(salvar).toHaveBeenCalled();
    expect(
      TestBed.inject(Avisos)
        .lista()
        .map((a) => a.texto),
    ).toContain('Backup salvo.');
  });

  it('em dia: nada na tela', async () => {
    const { el } = await montar(async (store) => {
      await comRegistro(store);
      await store.registrarBackup(store.montarBackup());
    });
    expect(el.querySelector('section')).toBeNull();
    expect(getComputedStyle(el).display).toBe('contents');
  });
});
