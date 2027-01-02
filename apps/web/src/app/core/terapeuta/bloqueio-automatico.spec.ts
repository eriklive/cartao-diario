import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ConfigBloqueio } from '@cartao/shared/models';
import { Avisos } from '../../ui/avisos';
import { Relogio } from '../relogio';
import { BloqueioAutomatico, CLASSE_CAPA, TEXTO_AVISO_INATIVIDADE } from './bloqueio-automatico';
import { SessaoTerapeuta, type MotivoBloqueio } from './sessao-terapeuta';

let visibilidade: DocumentVisibilityState = 'visible';

function montar(config: ConfigBloqueio = { aoSairMs: 60_000, semUsoMs: 300_000 }) {
  const relogio = { atraso: 0, agora: () => new Date(Date.now() + relogio.atraso) };
  const sessao = { bloqueio: signal(config), bloquear: vi.fn<(m: MotivoBloqueio) => void>() };
  TestBed.configureTestingModule({
    providers: [
      { provide: Relogio, useValue: relogio },
      { provide: SessaoTerapeuta, useValue: sessao },
    ],
  });
  const bloqueio = TestBed.inject(BloqueioAutomatico);
  const avisos = TestBed.inject(Avisos);
  bloqueio.iniciar();
  const passar = (ms: number) => vi.advanceTimersByTime(ms);
  return { relogio, sessao, bloqueio, avisos, passar };
}

function mudarVisibilidade(estado: DocumentVisibilityState) {
  visibilidade = estado;
  document.dispatchEvent(new Event('visibilitychange'));
}
const comCapa = () => document.documentElement.classList.contains(CLASSE_CAPA);

beforeEach(() => {
  visibilidade = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibilidade);
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date', 'performance'] });
});
afterEach(() => {
  TestBed.inject(BloqueioAutomatico).parar();
  document.documentElement.classList.remove(CLASSE_CAPA);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('bloqueio automático', () => {
  it('cobre a tela na hora ao sair e tira a capa se voltar dentro do tempo', () => {
    const t = montar();
    mudarVisibilidade('hidden');
    expect(comCapa()).toBe(true);
    t.passar(30_000);
    mudarVisibilidade('visible');
    expect(comCapa()).toBe(false);
    expect(t.sessao.bloquear).not.toHaveBeenCalled();
  });

  it('bloqueia ao voltar depois de 61 s, mantendo a capa', () => {
    const t = montar();
    window.dispatchEvent(new Event('pagehide'));
    mudarVisibilidade('hidden');
    t.passar(61_000);
    mudarVisibilidade('visible');
    expect(t.sessao.bloquear).toHaveBeenCalledWith('ausencia');
    expect(comCapa()).toBe(true);
  });

  it('"Imediatamente" bloqueia em qualquer volta', () => {
    const t = montar({ aoSairMs: 0, semUsoMs: 300_000 });
    mudarVisibilidade('hidden');
    mudarVisibilidade('visible');
    expect(t.sessao.bloquear).toHaveBeenCalledWith('ausencia');
  });

  it('o relógio voltando não encurta o tempo fora', () => {
    const t = montar();
    mudarVisibilidade('hidden');
    t.passar(70_000);
    t.relogio.atraso = -3_600_000;
    mudarVisibilidade('visible');
    expect(t.sessao.bloquear).toHaveBeenCalledWith('ausencia');
  });

  it('avisa aos 4 min 30 s; "Continuar usando" recomeça a contagem', () => {
    const t = montar();
    t.passar(269_000);
    expect(t.avisos.lista()).toEqual([]);
    t.passar(1000);
    const [aviso] = t.avisos.lista();
    expect(aviso.texto).toBe(TEXTO_AVISO_INATIVIDADE);
    expect(aviso.fixo).toBe(true);
    aviso.acoes[0].executar();
    expect(t.avisos.lista()).toEqual([]);
    t.passar(269_000);
    expect(t.sessao.bloquear).not.toHaveBeenCalled();
  });

  it('qualquer toque ou tecla fecha o aviso; sem nada, bloqueia aos 5 min', () => {
    const t = montar();
    t.passar(271_000);
    document.dispatchEvent(new Event('keydown'));
    expect(t.avisos.lista()).toEqual([]);
    t.passar(299_000);
    expect(t.sessao.bloquear).not.toHaveBeenCalled();
    t.passar(1000);
    expect(t.sessao.bloquear).toHaveBeenCalledWith('inatividade');
  });

  it('o tempo parado é medido pelo relógio: toque depois do prazo bloqueia', () => {
    const t = montar({ aoSairMs: 60_000, semUsoMs: 120_000 });
    t.relogio.atraso = 600_000;
    document.dispatchEvent(new Event('pointerdown'));
    expect(t.sessao.bloquear).toHaveBeenCalledWith('inatividade');
  });

  it('parado, não escuta mais nada', () => {
    const t = montar();
    t.bloqueio.parar();
    mudarVisibilidade('hidden');
    t.passar(600_000);
    expect(comCapa()).toBe(false);
    expect(t.sessao.bloquear).not.toHaveBeenCalled();
  });
});
