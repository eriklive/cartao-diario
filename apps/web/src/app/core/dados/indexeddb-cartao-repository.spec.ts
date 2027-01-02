import Dexie from 'dexie';
import { PerfilSchema, type Perfil, type Registro } from '@cartao/shared/models';
import { BancoCartao, ESQUEMA_V1, IndexedDbCartaoRepository } from './indexeddb-cartao-repository';

const T = '2026-10-18T21:00:00.000Z';
let sequencia = 0;
const novoNome = () => `migracao-${++sequencia}`;

const perfil: Perfil = { nome: 'Ana', lembrete: { ativo: false, horario: '21:00' }, atualizadoEm: T };

function registro(p: Partial<Registro> & Pick<Registro, 'data' | 'comportamentoId'>): Registro {
  return { intensidade: 3, seguiu: false, criadoEm: T, atualizadoEm: T, ...p };
}

/** O banco como o app publicado (versão 1) deixava no aparelho. */
async function criarBancoV1(nome: string, dados: { perfil?: Perfil; registros?: Registro[] }) {
  const v1 = new Dexie(nome);
  v1.version(1).stores(ESQUEMA_V1);
  await v1.open();
  if (dados.perfil) await v1.table('perfil').put(dados.perfil, 'perfil');
  if (dados.registros) await v1.table('registros').bulkPut(dados.registros);
  await v1.table('dias').put({ data: '2026-10-13', concluidoEm: T, criadoEm: T, atualizadoEm: T });
  v1.close();
}

async function abrir(nome: string) {
  const banco = new BancoCartao(nome);
  const dados = await new IndexedDbCartaoRepository(banco).lerTudo();
  return { banco, dados };
}

describe('BancoCartao: migração para a versão 2', () => {
  const registros = [
    registro({
      data: '2026-10-13',
      comportamentoId: 'a',
      usoHabilidade: 5,
      habilidades: ['interpessoal.dear', 'tolerancia.tip', 'interpessoal.man'],
    }),
    registro({ data: '2026-10-13', comportamentoId: 'b', intensidade: 0, usoHabilidade: 0, habilidades: [] }),
    registro({ data: '2026-10-14', comportamentoId: 'a', usoHabilidade: 2 }),
    registro({ data: '2026-10-15', comportamentoId: 'a', habilidades: ['interpessoal.man'], removidoEm: T }),
  ];

  it('troca DEAR e MAN por um único DEAR MAN, sem perder registro nem outro campo', async () => {
    const nome = novoNome();
    await criarBancoV1(nome, { perfil, registros });
    const { banco, dados } = await abrir(nome);

    expect(banco.verno).toBe(3);
    expect(dados.registros).toHaveLength(4);
    const porChave = new Map(dados.registros.map((r) => [`${r.data}|${r.comportamentoId}`, r]));
    expect(porChave.get('2026-10-13|a')).toEqual({
      ...registros[0],
      habilidades: ['interpessoal.dear-man', 'tolerancia.tip'],
    });
    expect(porChave.get('2026-10-13|b')).toEqual(registros[1]);
    expect(porChave.get('2026-10-14|a')).toEqual(registros[2]);
    expect(porChave.get('2026-10-15|a')).toEqual({ ...registros[3], habilidades: ['interpessoal.dear-man'] });
    expect(dados.dias).toEqual([{ data: '2026-10-13', concluidoEm: T, criadoEm: T, atualizadoEm: T }]);
    expect(dados.perfil).toEqual({ ...perfil, avisoNomesHabilidades: 'pendente', diarioId: expect.any(String) });
    banco.close();
  });

  it('é idempotente: abrir de novo não muda nada', async () => {
    const nome = novoNome();
    await criarBancoV1(nome, { perfil, registros });
    const primeira = await abrir(nome);
    primeira.banco.close();
    const segunda = await abrir(nome);
    expect(segunda.dados).toEqual(primeira.dados);
    segunda.banco.close();
  });

  it('é idempotente com um banco v1 que já tem DEAR MAN (catálogo novo gravando antes da migração)', async () => {
    const nome = novoNome();
    const jaCanonico = [
      registro({
        data: '2026-10-13',
        comportamentoId: 'a',
        habilidades: ['interpessoal.dear-man', 'interpessoal.dear', 'tolerancia.tip'],
      }),
      registro({ data: '2026-10-14', comportamentoId: 'a', habilidades: ['interpessoal.dear-man'] }),
    ];
    await criarBancoV1(nome, { perfil, registros: jaCanonico });
    const { banco, dados } = await abrir(nome);
    const porData = new Map(dados.registros.map((r) => [r.data, r]));
    expect(porData.get('2026-10-13')?.habilidades).toEqual(['interpessoal.dear-man', 'tolerancia.tip']);
    expect(porData.get('2026-10-14')).toEqual(jaCanonico[1]);
    banco.close();
  });

  it('marca o aviso de nomes mesmo se os registros são só lápides, e não quando não há registros', async () => {
    const soLapides = novoNome();
    await criarBancoV1(soLapides, { perfil, registros: [registros[3]] });
    const a = await abrir(soLapides);
    expect(a.dados.perfil?.avisoNomesHabilidades).toBe('pendente');
    a.banco.close();

    const semRegistros = novoNome();
    await criarBancoV1(semRegistros, { perfil });
    const b = await abrir(semRegistros);
    expect(b.dados.perfil?.avisoNomesHabilidades).toBeUndefined();
    b.banco.close();

    const vazio = novoNome();
    await criarBancoV1(vazio, {});
    const c = await abrir(vazio);
    expect(c.dados.perfil).toBeNull();
    c.banco.close();
  });

  it('não reabre um aviso que a pessoa já dispensou', async () => {
    const nome = novoNome();
    await criarBancoV1(nome, { perfil: { ...perfil, avisoNomesHabilidades: 'dispensado' }, registros });
    const { banco, dados } = await abrir(nome);
    expect(dados.perfil?.avisoNomesHabilidades).toBe('dispensado');
    banco.close();
  });

  it('com a versão 1 aberta em outra aba, migra assim que a aba antiga fecha o banco', async () => {
    const nome = novoNome();
    await criarBancoV1(nome, { perfil, registros });
    const antiga = new Dexie(nome);
    antiga.version(1).stores(ESQUEMA_V1);
    await antiga.open();

    const { banco, dados } = await abrir(nome);
    expect(antiga.isOpen()).toBe(false);
    expect(dados.perfil?.avisoNomesHabilidades).toBe('pendente');
    banco.close();
  });
});

describe('BancoCartao: migração para a versão 3', () => {
  /** O banco como a versão 2 deixava no aparelho. */
  async function criarBancoV2(nome: string, comPerfil?: Perfil) {
    const v2 = new Dexie(nome);
    v2.version(1).stores(ESQUEMA_V1);
    v2.version(2).stores(ESQUEMA_V1);
    await v2.open();
    if (comPerfil) await v2.table('perfil').put(comPerfil, 'perfil');
    v2.close();
  }

  it('dá um diarioId ao perfil, e ele não muda nas aberturas seguintes', async () => {
    const nome = novoNome();
    await criarBancoV2(nome, perfil);
    const primeira = await abrir(nome);
    const diarioId = primeira.dados.perfil?.diarioId;
    expect(PerfilSchema.parse(primeira.dados.perfil).diarioId).toBe(diarioId);
    expect(diarioId).toBeTruthy();
    expect(primeira.dados.perfil).toEqual({ ...perfil, diarioId });
    primeira.banco.close();
    const segunda = await abrir(nome);
    expect(segunda.dados.perfil?.diarioId).toBe(diarioId);
    segunda.banco.close();
  });

  it('mantém o id que já existir e não inventa perfil', async () => {
    const comId = { ...perfil, diarioId: '3f2b8c1a-9d4e-4a7b-8c2d-1e5f6a7b8c9d' };
    const nome = novoNome();
    await criarBancoV2(nome, comId);
    const a = await abrir(nome);
    expect(a.dados.perfil).toEqual(comId);
    a.banco.close();

    const vazio = novoNome();
    await criarBancoV2(vazio);
    const b = await abrir(vazio);
    expect(b.dados.perfil).toBeNull();
    b.banco.close();
  });
});

describe('BancoCartao: outra janela com versão diferente', () => {
  it('fecha o banco e avisa quando outra janela abre uma versão mais nova', async () => {
    const nome = novoNome();
    const banco = new BancoCartao(nome);
    const repo = new IndexedDbCartaoRepository(banco);
    await repo.lerTudo();
    const aviso = vi.fn();
    repo.escutarDesatualizado(aviso);

    const nova = new Dexie(nome);
    nova.version(4).stores(ESQUEMA_V1);
    await nova.open();

    expect(aviso).toHaveBeenCalledWith('desatualizado');
    expect(banco.isOpen()).toBe(false);
    nova.close();
  });

  it('avisa quando a atualização desta aba fica bloqueada por uma aba antiga que não fecha', async () => {
    const nome = novoNome();
    // Conexão crua na versão 1 do Dexie (10), sem tratar `versionchange`.
    const antiga = await new Promise<IDBDatabase>((ok, falha) => {
      const req = indexedDB.open(nome, 10);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('perfil');
        db.createObjectStore('comportamentos', { keyPath: 'id' }).createIndex('tipo', 'tipo');
        db.createObjectStore('dias', { keyPath: 'data' });
        const r = db.createObjectStore('registros', { keyPath: ['data', 'comportamentoId'] });
        r.createIndex('data', 'data');
        r.createIndex('comportamentoId', 'comportamentoId');
        db.createObjectStore('fechamentos', { keyPath: 'semanaInicio' });
      };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => falha(req.error);
    });

    const banco = new BancoCartao(nome);
    const aviso = vi.fn();
    banco.escutarDesatualizado(aviso);
    const abrindo = banco.open();
    await vi.waitFor(() => expect(aviso).toHaveBeenCalledWith('bloqueado'));

    antiga.close();
    await abrindo;
    expect(banco.verno).toBe(3);
    banco.close();
  });
});
