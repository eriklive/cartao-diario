import { EnvironmentInjector, createEnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { DocumentoBase } from '@cartao/shared/models';
import { ErroDeValidacao } from '../dados/cartao-store';
import { Armazenamento } from '../plataforma/armazenamento';
import { Relogio } from '../relogio';
import { CofreTerapeuta, ModoJaExiste } from './cofre-terapeuta';
import { COFRE_TERAPEUTA, SessaoTerapeuta } from './sessao-terapeuta';
import { MENSAGEM_SEM_ESPACO, TerapeutaStore } from './terapeuta-store';

const PIN = '482915';
let sequencia = 0;

class RelogioFalso {
  readonly hoje = signal('2026-10-18');
  momento = new Date('2026-10-18T21:00:00.000Z').getTime();
  agora(): Date {
    return new Date(this.momento);
  }
  instante(): string {
    return this.agora().toISOString();
  }
}

const cofres: CofreTerapeuta[] = [];

/** Uma "aba": sessão e store próprios sobre o banco `nome`. */
function abrirAba(nome = `sessao-${++sequencia}`) {
  const cofre = new CofreTerapeuta(1000, nome);
  cofres.push(cofre);
  const relogio = new RelogioFalso();
  const injetor = createEnvironmentInjector(
    [
      SessaoTerapeuta,
      TerapeutaStore,
      { provide: COFRE_TERAPEUTA, useValue: cofre },
      { provide: Relogio, useValue: relogio },
    ],
    TestBed.inject(EnvironmentInjector),
  );
  return { nome, cofre, relogio, sessao: injetor.get(SessaoTerapeuta), store: injetor.get(TerapeutaStore) };
}

const doc = (id: string, extras: Record<string, unknown> = {}): DocumentoBase => ({
  id,
  tipo: 'nota',
  criadoEm: '2026-10-18T21:00:00.000Z',
  atualizadoEm: '2026-10-18T21:00:00.000Z',
  ...extras,
});

async function modoCriado() {
  const aba = abrirAba();
  await aba.sessao.carregar();
  await aba.sessao.criar(PIN);
  return aba;
}

async function errar(aba: ReturnType<typeof abrirAba>, vezes: number) {
  for (let i = 0; i < vezes; i++) await aba.sessao.desbloquear('000001');
}

afterEach(() => {
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
  for (const c of cofres.splice(0)) c.fechar();
});

describe('SessaoTerapeuta e TerapeutaStore', () => {
  it('criar o modo pede ao navegador para não apagar os dados', async () => {
    const pedir = vi.spyOn(TestBed.inject(Armazenamento), 'pedirPersistencia').mockResolvedValue(true);
    const t = abrirAba();
    expect(pedir).not.toHaveBeenCalled();
    await t.sessao.criar(PIN);
    expect(pedir).toHaveBeenCalledOnce();
  });

  it('com o armazenamento cheio, o PIN certo ainda abre o modo', async () => {
    const t = abrirAba();
    await t.sessao.criar(PIN);
    t.sessao.bloquear();
    const put = vi.spyOn(t.cofre.db.meta, 'put').mockRejectedValue(new Error('cheio'));
    await expect(t.sessao.desbloquear(PIN)).resolves.toEqual({ ok: true });
    expect(put).not.toHaveBeenCalled();

    t.sessao.bloquear();
    put.mockRestore();
    await t.sessao.desbloquear('111213');
    vi.spyOn(t.cofre.db.meta, 'put').mockRejectedValue(new Error('cheio'));
    await expect(t.sessao.desbloquear(PIN)).resolves.toEqual({ ok: true });
  });

  it('falha ao procurar o modo não fica guardada; modo criado em outra aba é avisado como tal', async () => {
    const primeira = abrirAba();
    await primeira.sessao.criar(PIN);
    const t = abrirAba(primeira.nome);
    vi.spyOn(t.cofre, 'existe').mockRejectedValueOnce(new Error('passageiro'));
    await t.sessao.carregar();
    await t.sessao.carregar();
    expect(t.sessao.estado()).toBe('bloqueado');
    await expect(t.sessao.criar(PIN)).rejects.toBeInstanceOf(ModoJaExiste);
  });

  it('sem modo: inexistente; ao criar, desbloqueado com o perfil', async () => {
    const aba = abrirAba();
    expect(aba.sessao.estado()).toBe('carregando');
    await aba.sessao.carregar();
    expect(aba.sessao.estado()).toBe('inexistente');
    expect(await aba.sessao.suporteDisponivel()).toBe('ok');
    await aba.sessao.criar(PIN);
    expect(aba.sessao.estado()).toBe('desbloqueado');
    expect(aba.store.perfil()).toMatchObject({ id: 'perfil', recentes: [] });
  });

  it('bloquear solta a chave e esvazia o store; o PIN traz os dados de volta', async () => {
    const aba = await modoCriado();
    await aba.store.salvar([doc('n1')]);
    const gravar = vi.spyOn(aba.cofre, 'salvar');
    aba.sessao.bloquear();
    expect(aba.sessao.estado()).toBe('bloqueado');
    expect(aba.store.documentos()).toEqual([]);
    await expect(aba.store.salvar([doc('n2')])).rejects.toThrow(ErroDeValidacao);
    expect(gravar).not.toHaveBeenCalled();

    expect(await aba.sessao.desbloquear(PIN)).toEqual({ ok: true });
    expect(
      aba.store
        .colecao('nota')()
        .map((d) => d.id),
    ).toEqual(['n1']);
  });

  it('bloquear no meio do "Abrindo…" não abre a sessão nem conta erro', async () => {
    const aba = await modoCriado();
    aba.sessao.bloquear();
    const tentativa = aba.sessao.desbloquear(PIN);
    aba.sessao.bloquear('ausencia');
    expect(await tentativa).toEqual({ ok: false, motivo: 'cancelado' });
    expect(aba.sessao.estado()).toBe('bloqueado');
    expect(await aba.sessao.tentativas()).toEqual({ erros: 0 });

    const errada = aba.sessao.desbloquear('000001');
    aba.sessao.bloquear('ausencia');
    expect(await errada).toEqual({ ok: false, motivo: 'cancelado' });
    expect(await aba.sessao.tentativas()).toEqual({ erros: 0 });
  });

  it('depois de 5 erros, nem o PIN certo é tentado durante a pausa, e nada mais conta', async () => {
    const aba = await modoCriado();
    aba.sessao.bloquear();
    await errar(aba, 5);
    const abrir = vi.spyOn(aba.cofre, 'abrir');
    expect(await aba.sessao.desbloquear(PIN)).toMatchObject({ ok: false, motivo: 'pausa', tentativas: { erros: 5 } });
    expect(abrir).not.toHaveBeenCalled();
    expect((await aba.sessao.tentativas()).erros).toBe(5);

    aba.relogio.momento += 30_000;
    expect(await aba.sessao.desbloquear(PIN)).toEqual({ ok: true });
    expect(await aba.sessao.tentativas()).toEqual({ erros: 0 });
  });

  it('trocar o PIN: atual errado conta no mesmo contador; certo, só o novo abre', async () => {
    const aba = await modoCriado();
    expect(await aba.sessao.trocarPin('000001', '903817')).toMatchObject({ ok: false, motivo: 'pin' });
    expect((await aba.sessao.tentativas()).erros).toBe(1);
    expect(await aba.sessao.trocarPin(PIN, '903817')).toEqual({ ok: true });
    aba.sessao.bloquear();
    expect(await aba.sessao.desbloquear(PIN)).toMatchObject({ ok: false, motivo: 'pin' });
    expect(await aba.sessao.desbloquear('903817')).toEqual({ ok: true });
    await expect(aba.sessao.trocarPin('903817', '123456')).rejects.toThrow(ErroDeValidacao);
  });

  it('bloquear numa aba bloqueia a outra; gravar numa aba recarrega a outra', async () => {
    const a = await modoCriado();
    const b = abrirAba(a.nome);
    await b.sessao.carregar();
    expect(b.sessao.estado()).toBe('bloqueado');
    await b.sessao.desbloquear(PIN);

    await a.store.salvar([doc('n1')]);
    await vi.waitFor(() => expect(b.store.colecao('nota')()).toHaveLength(1));

    a.sessao.bloquear();
    await vi.waitFor(() => expect(b.sessao.estado()).toBe('bloqueado'));
    expect(b.store.documentos()).toEqual([]);

    await a.sessao.apagarModo();
    expect(a.sessao.estado()).toBe('inexistente');
    await vi.waitFor(() => expect(b.sessao.estado()).toBe('inexistente'));
  });

  it('salvar avança a última mudança e aparece na coleção; remover por paciente apaga só os dele', async () => {
    const aba = await modoCriado();
    const antes = aba.store.perfil()?.ultimaMudancaEm;
    aba.relogio.momento += 60_000;
    await aba.store.salvar([
      doc('a', { pacienteId: 'p1' }),
      doc('b', { pacienteId: 'p2' }),
      doc('c', { pacienteId: 'p1' }),
      doc('d', { removidoEm: '2026-10-18T21:00:00.000Z' }),
    ]);
    expect(aba.store.perfil()?.ultimaMudancaEm).not.toBe(antes);
    expect(
      aba.store
        .colecao('nota')()
        .map((d) => d.id),
    ).toEqual(['a', 'b', 'c']);

    await aba.store.removerPorPaciente('p1');
    expect(
      aba.store
        .colecao('nota')()
        .map((d) => d.id),
    ).toEqual(['b']);
    aba.sessao.bloquear();
    await aba.sessao.desbloquear(PIN);
    expect(
      aba.store
        .documentos()
        .map((d) => d.id)
        .sort(),
    ).toEqual(['b', 'd', 'perfil']);
  });

  it('nome: gravações ao mesmo tempo não se atropelam, e mudança sem dado novo não conta', async () => {
    const aba = await modoCriado();
    await Promise.all([aba.store.definirNome('  Fernanda '), aba.store.salvar([doc('n1')])]);
    expect(aba.store.perfil()?.nome).toBe('Fernanda');
    const antes = aba.store.perfil()?.ultimaMudancaEm;
    aba.relogio.momento += 60_000;
    await aba.store.salvar([doc('n2')], { mudanca: false });
    expect(aba.store.perfil()?.ultimaMudancaEm).toBe(antes);
    await aba.store.definirNome('');
    expect(aba.store.perfil()?.nome).toBeUndefined();
    await expect(aba.store.definirNome('x'.repeat(41))).rejects.toThrow(ErroDeValidacao);
  });

  it('falha de gravação vira a mensagem da UX e nada muda na tela', async () => {
    const aba = await modoCriado();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(aba.cofre, 'salvar').mockRejectedValueOnce(new Error('QuotaExceededError'));
    await expect(aba.store.salvar([doc('n1')])).rejects.toThrow(MENSAGEM_SEM_ESPACO);
    expect(aba.store.colecao('nota')()).toEqual([]);
    await aba.store.salvar([doc('n2')]);
    expect(aba.store.colecao('nota')()).toHaveLength(1);
  });
});

describe('conferir o PIN atual', () => {
  it('erra no mesmo contador, acerta sem mudar a sessão e respeita a pausa', async () => {
    const t = abrirAba();
    await t.sessao.criar(PIN);
    await expect(t.sessao.conferirPin('111213')).resolves.toMatchObject({ motivo: 'pin', tentativas: { erros: 1 } });
    await expect(t.sessao.conferirPin(PIN)).resolves.toEqual({ ok: true });
    expect((await t.sessao.tentativas()).erros).toBe(0);
    expect(t.sessao.estado()).toBe('desbloqueado');
    for (let i = 0; i < 5; i++) await t.sessao.conferirPin('111213');
    await expect(t.sessao.conferirPin(PIN)).resolves.toMatchObject({ motivo: 'pausa' });
  });
});

describe('backup e PIN', () => {
  it('diz se a senha é o PIN sem contar tentativa; a data do backup não conta como mudança', async () => {
    const t = abrirAba();
    await t.sessao.criar('482915730264');
    await expect(t.sessao.senhaAbreCofre('482915730264')).resolves.toBe(true);
    await expect(t.sessao.senhaAbreCofre('111222333444')).resolves.toBe(false);
    expect((await t.sessao.tentativas()).erros).toBe(0);

    const antes = t.store.perfil()?.ultimaMudancaEm;
    const registrar = t.store.prepararRegistroDeBackup();
    // Bloqueou enquanto o menu de compartilhar estava aberto: a data é gravada mesmo assim.
    t.sessao.bloquear('ausencia');
    await registrar('2026-10-19T10:00:00.000Z');
    await t.sessao.desbloquear('482915730264');
    expect(t.store.perfil()).toMatchObject({ ultimoBackupEm: '2026-10-19T10:00:00.000Z', ultimaMudancaEm: antes });
  });
});

describe('restaurar com PIN novo', () => {
  it('aparelho sem o modo: cria com o conteúdo recebido e abre', async () => {
    const aba = abrirAba();
    await aba.sessao.carregar();
    await aba.sessao.restaurarComPinNovo('730164', [doc('a')]);
    expect(aba.sessao.estado()).toBe('desbloqueado');
    aba.sessao.bloquear();
    expect(await aba.sessao.desbloquear('730164')).toEqual({ ok: true });
    expect(aba.store.documentos().map((d) => d.id)).toEqual(['a']);
  });

  it('modo bloqueado: troca tudo, o PIN antigo deixa de valer e as tentativas zeram', async () => {
    const aba = await modoCriado();
    aba.sessao.bloquear();
    await errar(aba, 3);
    await aba.sessao.restaurarComPinNovo('730164', [doc('b')]);
    expect(aba.store.documentos().map((d) => d.id)).toEqual(['b']);
    expect((await aba.sessao.tentativas()).erros).toBe(0);
    aba.sessao.bloquear();
    expect((await aba.sessao.desbloquear(PIN)).ok).toBe(false);
    expect(await aba.sessao.desbloquear('730164')).toEqual({ ok: true });
  });

  it('PIN fácil: nada muda', async () => {
    const aba = await modoCriado();
    await expect(aba.sessao.restaurarComPinNovo('123456', [doc('b')])).rejects.toThrow(ErroDeValidacao);
    aba.sessao.bloquear();
    expect(await aba.sessao.desbloquear(PIN)).toEqual({ ok: true });
  });

  it('com o modo aberto, o store substitui tudo com a chave atual', async () => {
    const aba = await modoCriado();
    await aba.store.salvar([doc('velho')]);
    const perfil = aba.store.perfil();
    if (!perfil) throw new Error('sem perfil');
    await aba.store.substituirTudo([perfil, doc('novo')]);
    aba.sessao.bloquear();
    await aba.sessao.desbloquear(PIN);
    expect(
      aba.store
        .documentos()
        .map((d) => d.id)
        .sort(),
    ).toEqual(['novo', 'perfil']);
  });
});
