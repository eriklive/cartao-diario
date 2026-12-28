import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { paraDataLocal } from '@cartao/shared/domain';
import { CartaoRepository } from '../../core/dados/cartao-repository';
import { CartaoStore } from '../../core/dados/cartao-store';
import { BancoCartao, IndexedDbCartaoRepository } from '../../core/dados/indexeddb-cartao-repository';
import { Instalacao } from '../../core/plataforma/instalacao';
import { Relogio } from '../../core/relogio';
import { HojePagina } from './hoje';

/** Domingo, 18 de outubro de 2026. */
const HOJE = '2026-10-18';

class RelogioFalso {
  readonly hoje = signal(HOJE);
  momento = new Date('2026-10-18T21:00:00-03:00');
  agora(): Date {
    return this.momento;
  }
  instante(): string {
    return this.agora().toISOString();
  }
  atualizar(): string {
    const hoje = paraDataLocal(this.momento);
    this.hoje.set(hoje);
    return hoje;
  }
}

class InstalacaoFalsa {
  readonly convidar = signal(false);
  readonly dispensado = signal(false);
  readonly podeInstalarDireto = signal(true);
  readonly ehIos = false;
  dispensar(): void {
    this.dispensado.set(true);
  }
  instalar(): Promise<boolean> {
    return Promise.resolve(false);
  }
}

let sequencia = 0;

interface Opcoes {
  nome?: string | null;
  preparar?: (store: CartaoStore, id: (nome: string) => string) => Promise<void>;
  convidar?: boolean;
}

async function montar({ nome = 'Ana', preparar, convidar = false }: Opcoes = {}) {
  TestBed.resetTestingModule();
  const instalacao = new InstalacaoFalsa();
  instalacao.convidar.set(convidar);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: CartaoRepository, useValue: new IndexedDbCartaoRepository(new BancoCartao(`hoje-${++sequencia}`)) },
      { provide: Relogio, useClass: RelogioFalso },
      { provide: Instalacao, useValue: instalacao },
    ],
  });
  const store = TestBed.inject(CartaoStore);
  await store.aguardarCarga();
  if (nome !== null) {
    await store.concluirOnboarding({ nome, alvos: [], lembrete: { ativo: false, horario: '21:00' } });
  }
  const id = (n: string) => store.comportamentos().find((c) => c.nome === n)?.id ?? '';
  await preparar?.(store, id);
  const fixture = TestBed.createComponent(HojePagina);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const relogio = TestBed.inject(Relogio) as unknown as RelogioFalso;
  return { fixture, el, store, relogio, instalacao };
}

const texto = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

describe('HojePagina', () => {
  it('saúda pelo nome e mostra só menu, saudação, "Novo registro" e CVV, nessa ordem', async () => {
    const { el } = await montar({ nome: 'Ana' });
    const inicio = el.querySelector('section.inicio');
    expect(texto(inicio?.querySelector('h1'))).toBe('Olá, Ana');
    expect(inicio?.querySelector('h1')?.getAttribute('tabindex')).toBe('-1');
    expect(
      [...(inicio?.children ?? [])].map((c) => c.tagName.toLowerCase() + (c.className ? `.${c.className}` : '')),
    ).toEqual([
      'cd-menu-principal.menu',
      'h1.saudacao',
      'div.inicio__espaco',
      'button.cd-botao cd-botao--primario cd-botao--largo novo-registro',
      'cd-apoio-cvv.apoio',
    ]);
    const botao = inicio?.querySelector<HTMLButtonElement>('button.novo-registro');
    expect(texto(botao)).toBe('Novo registro');
    expect(botao?.type).toBe('button');
    expect(botao?.disabled).toBe(false);
    expect(el.querySelector('cd-apoio-destaque')).toBeNull();
    // Nada do que saiu da home.
    expect(el.textContent).not.toContain('Registro de hoje');
    expect(el.textContent).not.toContain('Semana de');
    expect(el.textContent).not.toContain('Fechar a semana');
    expect(el.querySelector('section.avisos')).toBeNull();
  });

  it('sem nome disponível, a saudação é "Olá!"', async () => {
    const { el } = await montar({ nome: null });
    expect(texto(el.querySelector('h1'))).toBe('Olá!');
  });

  it('o nome trocado aparece na saudação sem recarregar', async () => {
    const { el, store, fixture } = await montar({ nome: 'Ana' });
    const perfil = store.perfil();
    if (!perfil) throw new Error('sem perfil');
    await TestBed.inject(CartaoRepository).salvar({ perfil: { ...perfil, nome: 'Bia' } });
    await store.recarregar();
    await fixture.whenStable();
    expect(texto(el.querySelector('h1'))).toBe('Olá, Bia');
  });

  it('com o apoio em destaque, ele vem antes do "Novo registro" e o CVV do pé some', async () => {
    const { el } = await montar({
      preparar: (store, id) => store.salvarResposta(HOJE, id('Me matar'), { intensidade: 4, seguiu: false }),
    });
    const inicio = el.querySelector('section.inicio');
    const nomes = [...(inicio?.children ?? [])].map((c) => c.tagName.toLowerCase());
    expect(nomes).toEqual(['cd-menu-principal', 'h1', 'div', 'cd-apoio-destaque', 'button']);
    expect(el.querySelector('cd-apoio-cvv')).toBeNull();
  });

  describe('seção "Avisos"', () => {
    it('não existe sem aviso', async () => {
      const { el } = await montar();
      expect(el.querySelector('section.avisos')).toBeNull();
      expect(el.querySelector('main')?.classList).not.toContain('com-avisos');
    });

    it('existe com o convite para instalar, com h2 "Avisos" e o chevron decorativo', async () => {
      const { el } = await montar({ convidar: true });
      const avisos = el.querySelector('section.avisos');
      expect(texto(avisos?.querySelector('h2'))).toBe('Avisos');
      expect(avisos?.querySelector('.espiada__chevron')?.getAttribute('aria-hidden')).toBe('true');
      expect(avisos?.querySelector('cd-convite-instalar')).not.toBeNull();
      expect(el.querySelector('main')?.classList).toContain('com-avisos');
    });

    it('existe com o backup pendente', async () => {
      const { el } = await montar({
        preparar: (store, id) => store.salvarResposta(HOJE, id('Me ferir'), { intensidade: 1, seguiu: false }),
      });
      expect(el.querySelector('section.avisos cd-lembrete-backup')?.textContent).toContain('Faça um backup');
    });

    it('com os três avisos, a ordem é nomes → convite → backup, todos abaixo da primeira tela', async () => {
      const { el } = await montar({
        convidar: true,
        preparar: async (store, id) => {
          await store.salvarResposta(HOJE, id('Me ferir'), { intensidade: 1, seguiu: false });
          const perfil = store.perfil();
          if (!perfil) throw new Error('sem perfil');
          await TestBed.inject(CartaoRepository).salvar({ perfil: { ...perfil, avisoNomesHabilidades: 'pendente' } });
          await store.recarregar();
        },
      });
      expect(el.querySelector('section.inicio .aviso-nomes, section.inicio cd-convite-instalar')).toBeNull();
      const avisos = el.querySelector('section.avisos');
      const cartoes = [...(avisos?.querySelectorAll('.aviso-nomes, cd-convite-instalar, cd-lembrete-backup') ?? [])];
      expect(cartoes.map((c) => c.tagName.toLowerCase())).toEqual([
        'section',
        'cd-convite-instalar',
        'cd-lembrete-backup',
      ]);
    });

    it('some quando o último aviso é dispensado', async () => {
      const { el, fixture, instalacao } = await montar({ convidar: true });
      expect(el.querySelector('section.avisos')).not.toBeNull();
      instalacao.dispensar();
      await fixture.whenStable();
      expect(el.querySelector('section.avisos')).toBeNull();
    });
  });

  it('"Novo registro" abre o dia da data do toque, não o da abertura da tela', async () => {
    const { el, relogio } = await montar();
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    // A tela abriu no domingo; o toque acontece depois da meia-noite.
    relogio.momento = new Date('2026-10-19T00:05:00-03:00');
    el.querySelector<HTMLButtonElement>('button.novo-registro')?.click();
    expect(navegar).toHaveBeenCalledWith(['/dia', '2026-10-19']);
    // E o "hoje" do app vira junto, para a página do dia não tratar a data como futura.
    expect(relogio.hoje()).toBe('2026-10-19');
  });
});
