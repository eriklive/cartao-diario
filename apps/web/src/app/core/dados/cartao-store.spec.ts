import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { diaPreenchido, habilidadesMaisUsadas, incompletasDoDia, lerBackup } from '@cartao/shared/domain';
import { Relogio } from '../relogio';
import { PREFIXO_ESPELHO_ANOTACAO } from '../plataforma/espelho-anotacao';
import type { Dados } from '@cartao/shared/models';
import { CartaoRepository } from './cartao-repository';
import { CartaoStore, ErroDeValidacao } from './cartao-store';
import { BancoCartao, IndexedDbCartaoRepository } from './indexeddb-cartao-repository';

class RelogioFalso {
  readonly hoje = signal('2026-10-18');
  agora(): Date {
    return new Date('2026-10-18T21:00:00-03:00');
  }
  instante(): string {
    return this.agora().toISOString();
  }
}

const T = '2026-10-10T12:00:00.000Z';
let sequencia = 0;

async function criarStore(repo = new IndexedDbCartaoRepository(new BancoCartao(`teste-${++sequencia}`))) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: CartaoRepository, useValue: repo },
      { provide: Relogio, useClass: RelogioFalso },
    ],
  });
  const store = TestBed.inject(CartaoStore);
  await store.aguardarCarga();
  return { store, repo };
}

const resposta = { intensidade: 3, seguiu: false };

describe('CartaoStore', () => {
  it('começa vazio e sem configuração', async () => {
    const { store } = await criarStore();
    expect(store.carregado()).toBe(true);
    expect(store.configurado()).toBe(false);
    expect(store.comportamentos()).toEqual([]);
  });

  it('conclui o primeiro acesso com os 3 impulsos e os alvos, valendo para os dias que ainda dá para preencher', async () => {
    const { store, repo } = await criarStore();
    await store.concluirOnboarding({
      nome: '  Ana ',
      alvos: ['Gastar demais', 'gastar DEMAIS', 'Isolar-me'],
      lembrete: { ativo: true, horario: '21:00' },
    });

    expect(store.configurado()).toBe(true);
    expect(store.perfil()?.nome).toBe('Ana');
    expect(store.impulsos().map((c) => c.chave)).toEqual(['me-matar', 'me-ferir', 'usar-drogas']);
    expect(store.alvosAtivos().map((c) => c.nome)).toEqual(['Gastar demais', 'Isolar-me']);
    expect(store.comportamentos().every((c) => c.ativoDesde === '2026-10-12')).toBe(true);
    expect(store.primeiroDia()).toBe('2026-10-18');

    const gravado = await repo.lerTudo();
    expect(gravado.comportamentos).toHaveLength(5);
  });

  it('salva respostas normalizadas, limpa com lápide e puxa o início do uso para trás', async () => {
    const { store, repo } = await criarStore();
    await store.concluirOnboarding({ nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } });
    const ferir = store.impulsos()[1];

    await store.salvarResposta('2026-10-16', ferir.id, resposta);
    expect(store.registro('2026-10-16', ferir.id)).toMatchObject({ intensidade: 3, seguiu: false });
    // Registro novo não ganha H nem habilidades: são do dia.
    expect(store.registro('2026-10-16', ferir.id)).not.toHaveProperty('usoHabilidade');
    expect(store.registro('2026-10-16', ferir.id)).not.toHaveProperty('habilidades');
    await store.salvarResposta('2026-10-16', ferir.id, { intensidade: 0, seguiu: true });
    expect(store.registro('2026-10-16', ferir.id)).toEqual(expect.objectContaining({ intensidade: 0, seguiu: false }));
    expect(store.primeiroDia()).toBe('2026-10-16');

    await store.limparResposta('2026-10-16', ferir.id);
    expect(store.registro('2026-10-16', ferir.id)).toBeUndefined();
    const bruto = (await repo.lerTudo()).registros[0];
    expect(bruto.removidoEm).toBeTruthy();

    await store.salvarResposta('2026-10-16', ferir.id, resposta);
    expect(store.registro('2026-10-16', ferir.id)?.removidoEm).toBeUndefined();
    expect(store.registro('2026-10-16', ferir.id)?.criadoEm).toBe(bruto.criadoEm);
  });

  it('cria alvos com resposta, respeita o limite de 7 e arquiva/restaura', async () => {
    const { store } = await criarStore();
    await store.concluirOnboarding({ nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } });

    const alvo = await store.criarAlvo('Brigar', '2026-10-17', resposta);
    expect(alvo.ativoDesde).toBe('2026-10-17');
    expect(store.registro('2026-10-17', alvo.id)?.intensidade).toBe(3);
    await expect(store.criarAlvo('brigar', '2026-10-18')).rejects.toThrow(ErroDeValidacao);

    for (let i = 0; i < 6; i++) await store.criarAlvo(`Alvo ${i}`, '2026-10-18');
    expect(store.podeAdicionarAlvo()).toBe(false);
    await expect(store.criarAlvo('Mais um', '2026-10-18')).rejects.toThrow('limite de 7');

    await store.arquivarAlvo(alvo.id);
    expect(store.alvosArquivados().map((c) => c.nome)).toEqual(['Brigar']);
    expect(store.podeAdicionarAlvo()).toBe(true);
    await store.restaurarAlvo(alvo.id);
    expect(store.comportamento(alvo.id)?.arquivadoEm).toBeUndefined();
    await expect(store.arquivarAlvo(store.impulsos()[0].id)).rejects.toThrow(ErroDeValidacao);
  });

  it('salva o fechamento como rascunho e depois fecha a semana', async () => {
    const { store } = await criarStore();
    await store.concluirOnboarding({ nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } });
    const campos = {
      tarefaCasa: 'TIP',
      resultadoTarefa: '',
      progresso: 1,
      entradasSessao: { emocoes: 2 },
      notasTerapeuta: '',
    };
    await store.salvarFechamento('2026-10-12', campos, false);
    expect(store.fechamento('2026-10-12')?.fechadaEm).toBeUndefined();
    await store.salvarFechamento('2026-10-12', campos, true);
    const fechadaEm = store.fechamento('2026-10-12')?.fechadaEm;
    expect(fechadaEm).toBeTruthy();
    await store.salvarFechamento('2026-10-12', { ...campos, tarefaCasa: 'TIP e Mente Sábia' }, false);
    expect(store.fechamento('2026-10-12')).toMatchObject({ tarefaCasa: 'TIP e Mente Sábia', fechadaEm });
  });

  it('faz backup e restaura tudo em outro aparelho', async () => {
    const origem = await criarStore();
    await origem.store.concluirOnboarding({
      nome: 'Ana',
      alvos: ['Brigar'],
      lembrete: { ativo: true, horario: '22:00' },
    });
    await origem.store.salvarResposta('2026-10-18', origem.store.alvosAtivos()[0].id, resposta);
    await origem.store.concluirDia('2026-10-18');
    const backup = origem.store.montarBackup();
    await origem.store.registrarBackup(backup);
    expect(origem.store.perfil()?.ultimoBackupEm).toBe(backup.exportadoEm);

    const lido = lerBackup(JSON.stringify(backup));
    if (!lido.ok) throw new Error(lido.erro);
    const destino = await criarStore();
    await destino.store.restaurarBackup(lido.backup);
    expect(destino.store.configurado()).toBe(true);
    expect(destino.store.alvosAtivos().map((c) => c.nome)).toEqual(['Brigar']);
    expect(destino.store.indice().diasConcluidos.has('2026-10-18')).toBe(true);
    expect((await destino.repo.lerTudo()).registros).toHaveLength(1);
  });

  describe('identificador do diário', () => {
    const entrada = { nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } };
    const X = '3f2b8c1a-9d4e-4a7b-8c2d-1e5f6a7b8c9d';

    async function comBackup(diarioId: string | undefined) {
      const origem = await criarStore();
      await origem.store.concluirOnboarding(entrada);
      const backup = origem.store.montarBackup();
      const perfil = backup.dados.perfil;
      if (!perfil) throw new Error('sem perfil');
      const { diarioId: _, ...semId } = perfil;
      const lido = lerBackup(
        JSON.stringify({ ...backup, dados: { ...backup.dados, perfil: diarioId ? { ...semId, diarioId } : semId } }),
      );
      if (!lido.ok) throw new Error(lido.erro);
      return lido.backup;
    }

    it('o primeiro acesso cria o id e ele sai no backup', async () => {
      const { store } = await criarStore();
      await store.concluirOnboarding(entrada);
      expect(store.perfil()?.diarioId).toBeTruthy();
      expect(store.montarBackup().dados.perfil?.diarioId).toBe(store.perfil()?.diarioId);
    });

    it('restaurar usa o id do backup, mesmo num aparelho que já tem outro', async () => {
      const backup = await comBackup(X);
      const destino = await criarStore();
      await destino.store.concluirOnboarding(entrada);
      await destino.store.restaurarBackup(backup);
      expect(destino.store.perfil()?.diarioId).toBe(X);
      expect((await destino.repo.lerTudo()).perfil?.diarioId).toBe(X);
    });

    it('backup antigo sem id mantém o do aparelho; num aparelho novo, ganha um', async () => {
      const backup = await comBackup(undefined);
      const destino = await criarStore();
      await destino.store.concluirOnboarding(entrada);
      const doAparelho = destino.store.perfil()?.diarioId;
      await destino.store.restaurarBackup(backup);
      expect(destino.store.perfil()?.diarioId).toBe(doAparelho);

      const novo = await criarStore();
      await novo.store.restaurarBackup(backup);
      expect(novo.store.perfil()?.diarioId).toBeTruthy();
      expect((await novo.repo.lerTudo()).perfil?.diarioId).toBe(novo.store.perfil()?.diarioId);
    });
  });

  describe('ocultar "Usar drogas"', () => {
    async function configurado() {
      const r = await criarStore();
      await r.store.concluirOnboarding({ nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } });
      const id = (chave: string) => r.store.impulsos().find((c) => c.chave === chave)?.id ?? '';
      return { ...r, id };
    }

    it('oculta e mostra de novo sem perder registros, e ele volta ao registro do dia', async () => {
      const { store, repo, id } = await configurado();
      const drogas = id('usar-drogas');
      await store.salvarResposta('2026-10-14', drogas, resposta);
      expect(store.impulsoOculto()).toBeUndefined();

      await store.ocultarImpulso(drogas);
      expect(store.impulsoOculto()?.id).toBe(drogas);
      expect((await repo.lerTudo()).comportamentos.find((c) => c.id === drogas)?.ocultoEm).toBe(
        '2026-10-19T00:00:00.000Z',
      );
      expect((await repo.lerTudo()).registros.filter((r) => r.comportamentoId === drogas)).toHaveLength(1);

      await store.mostrarImpulso(drogas);
      expect(store.impulsoOculto()).toBeUndefined();
      const gravado = (await repo.lerTudo()).comportamentos.find((c) => c.id === drogas);
      expect(gravado && 'ocultoEm' in gravado).toBe(false);
      expect((await repo.lerTudo()).registros.filter((r) => r.comportamentoId === drogas)).toHaveLength(1);
    });

    it('recusa ocultar Me matar, Me ferir ou um alvo, e nada é gravado', async () => {
      const { store, repo, id } = await configurado();
      const alvo = await store.criarAlvo('Brigar', '2026-10-18');
      const salvar = vi.spyOn(repo, 'salvar');
      for (const c of [id('me-matar'), id('me-ferir'), alvo.id]) {
        await expect(store.ocultarImpulso(c)).rejects.toThrow(ErroDeValidacao);
        await expect(store.mostrarImpulso(c)).rejects.toThrow(ErroDeValidacao);
      }
      expect(salvar).not.toHaveBeenCalled();
      expect((await repo.lerTudo()).comportamentos.some((c) => c.ocultoEm)).toBe(false);
    });

    it('backup com "Usar drogas" oculto continua oculto ao restaurar', async () => {
      const origem = await configurado();
      await origem.store.ocultarImpulso(origem.id('usar-drogas'));
      const lido = lerBackup(JSON.stringify(origem.store.montarBackup()));
      if (!lido.ok) throw new Error(lido.erro);
      const destino = await criarStore();
      await destino.store.restaurarBackup(lido.backup);
      expect(destino.store.impulsoOculto()?.chave).toBe('usar-drogas');
      expect((await destino.repo.lerTudo()).comportamentos.find((c) => c.chave === 'usar-drogas')?.ocultoEm).toBe(
        '2026-10-19T00:00:00.000Z',
      );
    });
  });

  describe('aviso de nomes das habilidades', () => {
    async function comAviso(aviso?: 'pendente' | 'dispensado') {
      const r = await criarStore();
      await r.store.concluirOnboarding({ nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } });
      if (aviso) await r.store.atualizarPerfil({ avisoNomesHabilidades: aviso });
      return r;
    }

    it('só fica pendente com a marca da migração', async () => {
      expect((await comAviso()).store.avisoNomesPendente()).toBe(false);
      expect((await comAviso('dispensado')).store.avisoNomesPendente()).toBe(false);
      expect((await comAviso('pendente')).store.avisoNomesPendente()).toBe(true);
    });

    it('dispensar grava "dispensado"', async () => {
      const { store, repo } = await comAviso('pendente');
      await store.dispensarAvisoNomes();
      expect(store.avisoNomesPendente()).toBe(false);
      expect((await repo.lerTudo()).perfil?.avisoNomesHabilidades).toBe('dispensado');
    });

    it('se a gravação falha, some agora sem erro e volta na próxima abertura', async () => {
      const { store, repo } = await comAviso('pendente');
      vi.spyOn(repo, 'salvar').mockRejectedValueOnce(new Error('disco cheio'));
      await expect(store.dispensarAvisoNomes()).resolves.toBeUndefined();
      expect(store.avisoNomesPendente()).toBe(false);
      const reaberto = await criarStore(repo);
      expect(reaberto.store.avisoNomesPendente()).toBe(true);
    });
  });

  describe('H e habilidades do dia', () => {
    const tip = 'tolerancia.tip';
    const dearMan = 'interpessoal.dear-man';

    /** Um dia antigo: H 5 e [TIP] num comportamento, gravado antes do modelo do dia. */
    async function comDiaAntigo() {
      const ctx = await criarStore();
      await ctx.store.concluirOnboarding({ nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } });
      const [matar, ferir] = ctx.store.impulsos();
      await ctx.repo.salvar({
        registros: [
          {
            data: '2026-10-15',
            comportamentoId: ferir.id,
            intensidade: 3,
            seguiu: false,
            usoHabilidade: 5,
            habilidades: [tip],
            criadoEm: T,
            atualizadoEm: T,
          },
          {
            data: '2026-10-15',
            comportamentoId: matar.id,
            intensidade: 0,
            seguiu: false,
            usoHabilidade: 0,
            habilidades: [],
            criadoEm: T,
            atualizadoEm: T,
          },
        ],
      });
      const { store } = await criarStore(ctx.repo);
      return { store, repo: ctx.repo, matar, ferir };
    }

    it('marca uma habilidade num dia antigo materializando o dia, sem mexer no registro', async () => {
      const { store, repo, ferir } = await comDiaAntigo();
      expect(store.diaConsolidado('2026-10-15')).toEqual({ usoHabilidade: 5, habilidades: [tip], formatoAntigo: true });

      await store.marcarHabilidadeDoDia('2026-10-15', 'interpessoal.dear', true);

      const gravado = await repo.lerTudo();
      const dia = gravado.dias.find((d) => d.data === '2026-10-15');
      expect(dia).toMatchObject({ habilidades: [dearMan, tip], usoHabilidade: 5 });
      expect(gravado.registros.find((r) => r.comportamentoId === ferir.id)).toMatchObject({
        usoHabilidade: 5,
        habilidades: [tip],
      });
      expect(store.diaConsolidado('2026-10-15')).toEqual({
        usoHabilidade: 5,
        habilidades: [dearMan, tip],
        formatoAntigo: false,
      });

      await store.marcarHabilidadeDoDia('2026-10-15', tip, false);
      expect(store.diaConsolidado('2026-10-15').habilidades).toEqual([dearMan]);
    });

    it('mudar só a intensidade preserva os legados e materializa o dia com os valores derivados', async () => {
      const { store, repo, ferir } = await comDiaAntigo();
      await store.salvarResposta('2026-10-15', ferir.id, { intensidade: 4, seguiu: true });

      const gravado = await repo.lerTudo();
      expect(gravado.registros.find((r) => r.comportamentoId === ferir.id)).toMatchObject({
        intensidade: 4,
        seguiu: true,
        usoHabilidade: 5,
        habilidades: [tip],
        criadoEm: T,
      });
      expect(gravado.dias.find((d) => d.data === '2026-10-15')).toMatchObject({ usoHabilidade: 5, habilidades: [tip] });
    });

    it('não grava no registro campos que não são da resposta', async () => {
      const { store, repo, ferir } = await comDiaAntigo();
      const intruso = { intensidade: 2, seguiu: false, removidoEm: T, data: '1999-01-01' } as never;
      await store.salvarResposta('2026-10-15', ferir.id, intruso);
      const r = (await repo.lerTudo()).registros.find((x) => x.comportamentoId === ferir.id);
      expect(r?.removidoEm).toBeUndefined();
      expect(r?.data).toBe('2026-10-15');
    });

    it('responde H do dia, com null como "sem resposta" (diferente de 0), e valida a faixa', async () => {
      const { store, repo } = await criarStore();
      await store.responderUsoDoDia('2026-10-17', 0);
      expect(store.diaConsolidado('2026-10-17').usoHabilidade).toBe(0);
      await store.responderUsoDoDia('2026-10-17', null);
      expect(store.diaConsolidado('2026-10-17')).toEqual({
        usoHabilidade: null,
        habilidades: [],
        formatoAntigo: false,
      });
      expect((await repo.lerTudo()).dias[0]).toMatchObject({
        data: '2026-10-17',
        usoHabilidade: null,
        habilidades: [],
      });

      await expect(store.responderUsoDoDia('2026-10-17', 8)).rejects.toBeInstanceOf(ErroDeValidacao);
      await expect(store.responderUsoDoDia('2026-10-17', 2.5)).rejects.toBeInstanceOf(ErroDeValidacao);
      await expect(store.marcarHabilidadeDoDia('2026-10-17', 'nao vale', true)).rejects.toBeInstanceOf(ErroDeValidacao);
    });

    it('concluir um dia antigo materializa H e habilidades e mantém a data de conclusão', async () => {
      const { store, repo } = await comDiaAntigo();
      await store.concluirDia('2026-10-15');
      const dia = (await repo.lerTudo()).dias.find((d) => d.data === '2026-10-15');
      expect(dia).toMatchObject({
        concluidoEm: store.dados()?.dias[0].concluidoEm,
        usoHabilidade: 5,
        habilidades: [tip],
      });
      const primeiro = dia?.concluidoEm;
      await store.concluirDia('2026-10-15');
      expect((await repo.lerTudo()).dias.find((d) => d.data === '2026-10-15')?.concluidoEm).toBe(primeiro);
    });

    it('depois de concluir, marcar TIP no dia conta no dia, na Semana e na exportação', async () => {
      const { store } = await criarStore();
      await store.concluirOnboarding({ nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } });
      const ferir = store.impulsos()[1];
      await store.concluirDia('2026-10-18');
      await store.salvarResposta('2026-10-18', ferir.id, { intensidade: 3, seguiu: false });
      await store.marcarHabilidadeDoDia('2026-10-18', tip, true);
      await store.responderUsoDoDia('2026-10-18', 5);

      expect(store.diaConsolidado('2026-10-18')).toEqual({
        usoHabilidade: 5,
        habilidades: [tip],
        formatoAntigo: false,
      });
      expect(habilidadesMaisUsadas(store.indice(), '2026-10-12', '2026-10-18').map((h) => h.id)).toEqual([tip]);
      // Limpar o comportamento não mexe nas habilidades do dia, e o registro não guarda H nem habilidades.
      expect(store.registro('2026-10-18', ferir.id)).not.toHaveProperty('habilidades');
      await store.limparResposta('2026-10-18', ferir.id);
      expect(store.diaConsolidado('2026-10-18').habilidades).toEqual([tip]);
    });

    it('desmarcar o único comportamento com H e habilidades num dia antigo materializa o dia sem mudar de valor', async () => {
      const { store, repo, ferir } = await comDiaAntigo();
      await store.limparResposta('2026-10-15', ferir.id);

      expect(store.registro('2026-10-15', ferir.id)).toBeUndefined();
      expect(store.diaConsolidado('2026-10-15')).toEqual({
        usoHabilidade: 5,
        habilidades: [tip],
        formatoAntigo: false,
      });
      const gravado = await repo.lerTudo();
      expect(gravado.dias.find((d) => d.data === '2026-10-15')).toMatchObject({ usoHabilidade: 5, habilidades: [tip] });
      const lapide = gravado.registros.find((r) => r.comportamentoId === ferir.id);
      expect(lapide).toMatchObject({
        removidoEm: expect.any(String),
        usoHabilidade: 5,
        habilidades: [tip],
        criadoEm: T,
      });
    });

    it('desmarcar num dia antigo com falha do banco não grava a lápide nem o dia', async () => {
      const { store, repo, ferir } = await comDiaAntigo();
      const antes = store.dados();
      vi.spyOn(repo, 'salvar').mockRejectedValueOnce(new Error('disco cheio'));
      await expect(store.limparResposta('2026-10-15', ferir.id)).rejects.toThrow('disco cheio');
      expect(store.dados()).toBe(antes);
      expect(store.registro('2026-10-15', ferir.id)).toBeDefined();
      expect((await repo.lerTudo()).dias.find((d) => d.data === '2026-10-15')).toBeUndefined();
    });

    it('marcar um comportamento sem nota num dia antigo materializa o dia e mantém os legados dos outros', async () => {
      const { store, repo } = await comDiaAntigo();
      await store.concluirOnboarding({
        nome: 'Ana',
        alvos: ['Isolar-me'],
        lembrete: { ativo: false, horario: '21:00' },
      });
      const alvo = store.alvosAtivos()[0];
      await store.marcarComportamento('2026-10-15', alvo.id);
      expect((await repo.lerTudo()).dias.find((d) => d.data === '2026-10-15')).toMatchObject({
        usoHabilidade: 5,
        habilidades: [tip],
      });
    });

    it('se o banco falha, a memória não muda', async () => {
      const { store, repo } = await comDiaAntigo();
      const antes = store.dados();
      vi.spyOn(repo, 'salvar').mockRejectedValueOnce(new Error('disco cheio'));
      await expect(store.marcarHabilidadeDoDia('2026-10-15', dearMan, true)).rejects.toThrow('disco cheio');
      expect(store.dados()).toBe(antes);
      expect(store.diaConsolidado('2026-10-15').habilidades).toEqual([tip]);
    });
  });

  describe('linha marcada sem nota e "agiu?" sem resposta', () => {
    async function comImpulsos() {
      const ctx = await criarStore();
      await ctx.store.concluirOnboarding({ nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } });
      const [matar, ferir] = ctx.store.impulsos();
      return { ...ctx, matar, ferir };
    }

    it('marca sem nota, grava null/null e sobrevive à recarga contando como dia preenchido', async () => {
      const { store, repo, ferir } = await comImpulsos();
      await store.marcarComportamento('2026-10-17', ferir.id);
      expect(store.registro('2026-10-17', ferir.id)).toMatchObject({ intensidade: null, seguiu: null });

      const { store: recarregado } = await criarStore(repo);
      expect(recarregado.registro('2026-10-17', ferir.id)).toMatchObject({ intensidade: null, seguiu: null });
      expect(diaPreenchido(recarregado.indice(), '2026-10-17')).toBe(true);
      expect(incompletasDoDia(recarregado.indice(), '2026-10-17')).toBe(1);
    });

    it('marcar de novo um comportamento já registrado não muda nada', async () => {
      const { store, repo, ferir } = await comImpulsos();
      await store.salvarResposta('2026-10-17', ferir.id, { intensidade: 4, seguiu: true });
      const salvar = vi.spyOn(repo, 'salvar');
      await store.marcarComportamento('2026-10-17', ferir.id);
      expect(salvar).not.toHaveBeenCalled();
      expect(store.registro('2026-10-17', ferir.id)).toMatchObject({ intensidade: 4, seguiu: true });
    });

    it('responde impulso e "agiu?" separadamente, com as regras do 0 e do sem nota', async () => {
      const { store, ferir } = await comImpulsos();
      await store.marcarComportamento('2026-10-17', ferir.id);
      await store.responderImpulso('2026-10-17', ferir.id, 3);
      expect(store.registro('2026-10-17', ferir.id)).toMatchObject({ intensidade: 3, seguiu: null });
      expect(incompletasDoDia(store.indice(), '2026-10-17')).toBe(1);

      await store.responderAcao('2026-10-17', ferir.id, true);
      expect(store.registro('2026-10-17', ferir.id)).toMatchObject({ intensidade: 3, seguiu: true });
      expect(incompletasDoDia(store.indice(), '2026-10-17')).toBe(0);

      await store.responderImpulso('2026-10-17', ferir.id, 0);
      expect(store.registro('2026-10-17', ferir.id)).toMatchObject({ intensidade: 0, seguiu: false });

      await store.responderImpulso('2026-10-17', ferir.id, 2);
      await store.responderAcao('2026-10-17', ferir.id, true);
      await store.responderImpulso('2026-10-17', ferir.id, null);
      expect(store.registro('2026-10-17', ferir.id)).toMatchObject({ intensidade: null, seguiu: null });

      await store.responderImpulso('2026-10-17', ferir.id, 2);
      await store.responderAcao('2026-10-17', ferir.id, null);
      expect(store.registro('2026-10-17', ferir.id)).toMatchObject({ intensidade: 2, seguiu: null });
    });

    it('"agiu?" sem registro vigente não marca o comportamento sozinho', async () => {
      const { store, repo, ferir } = await comImpulsos();
      const salvar = vi.spyOn(repo, 'salvar');
      await store.responderAcao('2026-10-17', ferir.id, true);
      expect(salvar).not.toHaveBeenCalled();
      expect(store.registro('2026-10-17', ferir.id)).toBeUndefined();
    });

    it('recusa impulso fora de 0 a 5', async () => {
      const { store, repo, ferir } = await comImpulsos();
      const salvar = vi.spyOn(repo, 'salvar');
      await expect(store.responderImpulso('2026-10-17', ferir.id, 6)).rejects.toBeInstanceOf(ErroDeValidacao);
      await expect(store.responderImpulso('2026-10-17', ferir.id, 1.5)).rejects.toBeInstanceOf(ErroDeValidacao);
      expect(salvar).not.toHaveBeenCalled();
    });

    it('se o banco falha, a memória não muda', async () => {
      const { store, repo, ferir } = await comImpulsos();
      const antes = store.dados();
      vi.spyOn(repo, 'salvar').mockRejectedValue(new Error('disco cheio'));
      await expect(store.marcarComportamento('2026-10-17', ferir.id)).rejects.toThrow('disco cheio');
      await expect(store.responderImpulso('2026-10-17', ferir.id, 3)).rejects.toThrow('disco cheio');
      expect(store.dados()).toBe(antes);
      expect(store.registro('2026-10-17', ferir.id)).toBeUndefined();
    });

    it('backup com linha incompleta sai v3 e restaura com os null', async () => {
      const { store, ferir } = await comImpulsos();
      await store.marcarComportamento('2026-10-17', ferir.id);
      const lido = lerBackup(JSON.stringify(store.montarBackup()));
      if (!lido.ok) throw new Error(lido.erro);
      expect(lido.backup.schemaVersion).toBe(3);
      expect(lido.backup.dados.registros[0]).toMatchObject({ intensidade: null, seguiu: null });
    });
  });

  describe('anotação do dia', () => {
    const chaveEspelho = (data: string) => PREFIXO_ESPELHO_ANOTACAO + data;
    afterEach(() => localStorage.clear());

    it('grava como digitado (sem trim) e "" quando apagada', async () => {
      const { store, repo } = await criarStore();
      await store.salvarAnotacao('2026-10-17', '  Dia difícil.\n');
      expect((await repo.lerTudo()).dias[0]).toMatchObject({ data: '2026-10-17', anotacao: '  Dia difícil.\n' });
      await store.salvarAnotacao('2026-10-17', '');
      expect((await repo.lerTudo()).dias[0].anotacao).toBe('');
    });

    it('recusa mais de 4.000 caracteres sem gravar nada (nem o espelho)', async () => {
      const { store, repo } = await criarStore();
      const salvar = vi.spyOn(repo, 'salvar');
      await expect(store.salvarAnotacao('2026-10-17', 'a'.repeat(4001))).rejects.toBeInstanceOf(ErroDeValidacao);
      expect(salvar).not.toHaveBeenCalled();
      expect(localStorage.getItem(chaveEspelho('2026-10-17'))).toBeNull();
      await expect(store.salvarAnotacao('2026-10-17', 'a'.repeat(4000))).resolves.toBeUndefined();
    });

    it('escreve o espelho antes de gravar no banco e apaga depois do commit', async () => {
      const { store, repo } = await criarStore();
      let espelhoDuranteGravacao: string | null = null;
      const original = repo.salvar.bind(repo);
      vi.spyOn(repo, 'salvar').mockImplementation(async (m) => {
        espelhoDuranteGravacao = localStorage.getItem(chaveEspelho('2026-10-17'));
        await original(m);
      });
      await store.salvarAnotacao('2026-10-17', 'Texto');
      expect(espelhoDuranteGravacao).toBe('Texto');
      expect(localStorage.getItem(chaveEspelho('2026-10-17'))).toBeNull();
    });

    it('se a gravação falha, o espelho fica e a memória não muda', async () => {
      const { store, repo } = await criarStore();
      const antes = store.dados();
      vi.spyOn(repo, 'salvar').mockRejectedValueOnce(new Error('disco cheio'));
      await expect(store.salvarAnotacao('2026-10-17', 'Texto')).rejects.toThrow('disco cheio');
      expect(store.dados()).toBe(antes);
      expect(localStorage.getItem(chaveEspelho('2026-10-17'))).toBe('Texto');
    });

    it('espelharAnotacao escreve só o espelho; salvarAnotacao sem espelhar não sobrescreve um mais novo', async () => {
      const { store, repo } = await criarStore();
      const salvar = vi.spyOn(repo, 'salvar');
      store.espelharAnotacao('2026-10-17', 'novo');
      expect(salvar).not.toHaveBeenCalled();
      expect(localStorage.getItem(chaveEspelho('2026-10-17'))).toBe('novo');
      store.espelharAnotacao('2026-10-17', 'a'.repeat(4001));
      expect(localStorage.getItem(chaveEspelho('2026-10-17'))).toBe('novo');

      // O texto antigo da fila grava sem tocar no espelho do mais novo.
      await store.salvarAnotacao('2026-10-17', 'velho', { espelhar: false });
      expect(localStorage.getItem(chaveEspelho('2026-10-17'))).toBe('novo');
      await store.salvarAnotacao('2026-10-17', 'novo', { espelhar: false });
      expect(localStorage.getItem(chaveEspelho('2026-10-17'))).toBeNull();
    });

    it('não apaga o espelho de um texto mais novo escrito enquanto o anterior gravava', async () => {
      const { store } = await criarStore();
      const primeira = store.salvarAnotacao('2026-10-17', 'velho');
      localStorage.setItem(chaveEspelho('2026-10-17'), 'novo');
      await primeira;
      expect(localStorage.getItem(chaveEspelho('2026-10-17'))).toBe('novo');
    });

    it('na carga, grava o espelho pendente (app morto antes do commit) e apaga o espelho', async () => {
      const { repo } = await criarStore();
      await repo.salvar({
        dias: [
          {
            data: '2026-10-16',
            anotacao: 'antigo',
            usoHabilidade: null,
            habilidades: [],
            criadoEm: T,
            atualizadoEm: T,
          },
        ],
      });
      localStorage.setItem(chaveEspelho('2026-10-16'), 'antigo e o que faltou');
      localStorage.setItem(chaveEspelho('nao-e-data'), 'lixo');
      const { store } = await criarStore(repo);
      expect(store.dados()?.dias.find((d) => d.data === '2026-10-16')?.anotacao).toBe('antigo e o que faltou');
      expect((await repo.lerTudo()).dias.find((d) => d.data === '2026-10-16')?.anotacao).toBe('antigo e o que faltou');
      expect(localStorage.getItem(chaveEspelho('2026-10-16'))).toBeNull();
      expect(localStorage.getItem(chaveEspelho('nao-e-data'))).toBeNull();
    });

    it('restaurar backup apaga os espelhos pendentes', async () => {
      const { store } = await criarStore();
      await store.concluirOnboarding({ nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } });
      const backup = store.montarBackup();
      localStorage.setItem(chaveEspelho('2026-10-16'), 'de antes do backup');
      localStorage.setItem('outra.chave', 'fica');
      await store.restaurarBackup(backup);
      expect(localStorage.getItem(chaveEspelho('2026-10-16'))).toBeNull();
      expect(localStorage.getItem('outra.chave')).toBe('fica');
    });

    it('num dia antigo, anotar materializa o Dia com H e habilidades derivados', async () => {
      const { store, repo } = await criarStore();
      await store.concluirOnboarding({ nome: 'Ana', alvos: [], lembrete: { ativo: false, horario: '21:00' } });
      const ferir = store.impulsos()[1];
      await repo.salvar({
        registros: [
          {
            data: '2026-10-15',
            comportamentoId: ferir.id,
            intensidade: 3,
            seguiu: false,
            usoHabilidade: 5,
            habilidades: ['tolerancia.tip'],
            criadoEm: T,
            atualizadoEm: T,
          },
        ],
      });
      const { store: antigo } = await criarStore(repo);
      await antigo.salvarAnotacao('2026-10-15', 'Usei TIP.');
      expect((await repo.lerTudo()).dias.find((d) => d.data === '2026-10-15')).toMatchObject({
        anotacao: 'Usei TIP.',
        usoHabilidade: 5,
        habilidades: ['tolerancia.tip'],
      });
    });
  });

  it('recarrega quando outra aba grava no mesmo banco', async () => {
    const nome = `teste-abas-${++sequencia}`;
    const outraAba = new IndexedDbCartaoRepository(new BancoCartao(nome));
    const { store } = await criarStore(new IndexedDbCartaoRepository(new BancoCartao(nome)));
    expect(store.perfil()).toBeNull();

    await outraAba.salvar({
      perfil: { nome: 'Ana', lembrete: { ativo: false, horario: '21:00' }, atualizadoEm: new Date().toISOString() },
    });
    await vi.waitFor(() => expect(store.perfil()?.nome).toBe('Ana'));
  });
});

/** Repositório que falha nas primeiras `falhas` leituras e depois funciona. */
class RepositorioInstavel extends CartaoRepository {
  leituras = 0;
  constructor(private falhas: number) {
    super();
  }
  observar() {
    return {
      subscribe: (o: { next?: (d: Dados) => void; error?: (e: unknown) => void }) => {
        const falha = this.leituras++ < this.falhas;
        queueMicrotask(() =>
          falha
            ? o.error?.(new Error('IndexedDB indisponível'))
            : o.next?.({ perfil: null, comportamentos: [], dias: [], registros: [], fechamentos: [] }),
        );
        return { unsubscribe: () => undefined };
      },
    };
  }
  lerTudo(): Promise<Dados> {
    return Promise.reject(new Error('não usado'));
  }
  salvar(): Promise<void> {
    return Promise.resolve();
  }
  substituirTudo(): Promise<void> {
    return Promise.resolve();
  }
}

describe('CartaoStore.recarregar', () => {
  it('limpa o erro e lê de novo pelo mesmo caminho da carga inicial', async () => {
    const repo = new RepositorioInstavel(2);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { store } = await criarStore(repo as unknown as IndexedDbCartaoRepository);
    expect(store.erro()).toBeInstanceOf(Error);
    expect(store.carregado()).toBe(false);

    const segunda = store.recarregar();
    expect(store.erro()).toBeNull();
    await segunda;
    expect(store.erro()).toBeInstanceOf(Error);

    await store.recarregar();
    expect(store.erro()).toBeNull();
    expect(store.carregado()).toBe(true);
    expect(repo.leituras).toBe(3);
  });
});

/** Repositório que emite quando o teste manda (como o canal entre abas faz). */
class RepositorioManual extends CartaoRepository {
  observador: { next?: (d: Dados) => void; error?: (e: unknown) => void } = {};
  observar() {
    return {
      subscribe: (o: { next?: (d: Dados) => void; error?: (e: unknown) => void }) => {
        this.observador = o;
        queueMicrotask(() => o.next?.(VAZIO));
        return { unsubscribe: () => undefined };
      },
    };
  }
  lerTudo(): Promise<Dados> {
    return Promise.reject(new Error('não usado'));
  }
  salvar(): Promise<void> {
    return Promise.resolve();
  }
  substituirTudo(): Promise<void> {
    return Promise.resolve();
  }
}

const VAZIO: Dados = { perfil: null, comportamentos: [], dias: [], registros: [], fechamentos: [] };

describe('CartaoStore (releitura depois de uma falha)', () => {
  it('uma releitura que dá certo limpa o erro, sem precisar de "Tentar de novo"', async () => {
    const repo = new RepositorioManual();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { store } = await criarStore(repo as unknown as IndexedDbCartaoRepository);
    expect(store.carregado()).toBe(true);

    repo.observador.error?.(new Error('IndexedDB indisponível'));
    expect(store.erro()).toBeInstanceOf(Error);

    repo.observador.next?.(VAZIO);
    expect(store.erro()).toBeNull();
  });
});
