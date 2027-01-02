import Dexie from 'dexie';
import { PinIncorreto } from '@cartao/shared/domain';
import type { DocumentoBase, PerfilTerapeuta } from '@cartao/shared/models';
import { BancoCartao } from '../dados/indexeddb-cartao-repository';
import { CofreMudou, CofreTerapeuta, ModoJaExiste, NOME_BANCO_TERAPEUTA } from './cofre-terapeuta';

const T = '2026-10-18T21:00:00.000Z';
const PIN = '482915';
const ITERACOES = 1000;
let sequencia = 0;
const abertos: CofreTerapeuta[] = [];

function novoCofre(nome = `cofre-${++sequencia}`): CofreTerapeuta {
  const cofre = new CofreTerapeuta(ITERACOES, nome);
  abertos.push(cofre);
  return cofre;
}

const perfil: PerfilTerapeuta = {
  id: 'perfil',
  tipo: 'perfil-terapeuta',
  nome: 'Fernanda',
  ativadoEm: T,
  ultimaMudancaEm: T,
  recentes: [],
  criadoEm: T,
  atualizadoEm: T,
};

const documento = (i: number): DocumentoBase => ({
  id: `doc-${i}`,
  tipo: 'futuro',
  criadoEm: T,
  atualizadoEm: T,
  campoNovo: { n: i },
});

/** Tudo o que está no banco, em texto, como quem copia os arquivos do aparelho veria. */
async function cru(cofre: CofreTerapeuta): Promise<string> {
  const meta = await cofre.db.meta.toArray();
  const docs = await cofre.db.documentos.toArray();
  const bytes = docs.map((d) => new TextDecoder().decode(d.dados) + new TextDecoder().decode(d.iv));
  return JSON.stringify(meta) + docs.map((d) => d.id).join() + bytes.join();
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const c of abertos.splice(0)) c.fechar();
});

describe('CofreTerapeuta', () => {
  it('usa um banco próprio e não o cria só por perguntar se o modo existe', async () => {
    expect(NOME_BANCO_TERAPEUTA).toBe('cartao-diario-terapeuta');
    const cofre = novoCofre();
    expect(await cofre.existe()).toBe(false);
    expect(await Dexie.exists(`cofre-${sequencia}`)).toBe(false);
  });

  it('não deixa nome nem tipo legíveis em nenhuma tabela', async () => {
    const cofre = novoCofre();
    await cofre.criar(PIN, [perfil]);
    const conteudo = await cru(cofre);
    expect(conteudo).not.toContain('Fernanda');
    expect(conteudo).not.toContain('perfil-terapeuta');
    expect(cofre.db.tables.map((t) => [t.name, t.schema.indexes.length]).sort()).toEqual([
      ['documentos', 0],
      ['meta', 0],
    ]);
  });

  it('abre com o PIN certo, com chave não extraível; PIN errado não muda nada', async () => {
    const cofre = novoCofre();
    await cofre.criar(PIN, [perfil]);
    const chave = await cofre.abrir(PIN);
    expect(chave.extractable).toBe(false);
    expect(await cofre.lerTudo(chave)).toEqual([perfil]);

    const antes = await cru(cofre);
    await expect(cofre.abrir('000001')).rejects.toThrow(PinIncorreto);
    expect(await cru(cofre)).toBe(antes);
  });

  it('não cria por cima de um modo que já existe', async () => {
    const cofre = novoCofre();
    await cofre.criar(PIN, [perfil]);
    await expect(cofre.criar('903817', [])).rejects.toThrow(ModoJaExiste);
    await expect(cofre.abrir(PIN)).resolves.toBeDefined();
  });

  it('grava muitos documentos de uma vez (a cripto fica fora da transação) e mantém tipos desconhecidos', async () => {
    const cofre = novoCofre();
    const chave = await cofre.criar(PIN, [perfil]);
    const muitos = Array.from({ length: 50 }, (_, i) => documento(i));
    await cofre.salvar(chave, muitos);
    const lidos = await cofre.lerTudo(chave);
    expect(lidos).toHaveLength(51);
    expect(lidos.find((d) => d.id === 'doc-7')).toEqual(documento(7));

    await cofre.salvar(chave, [], ['doc-7']);
    await cofre.remover(['doc-8']);
    expect(await cofre.lerTudo(chave)).toHaveLength(49);
  });

  it('troca o PIN mudando só a meta', async () => {
    const cofre = novoCofre();
    await cofre.criar(PIN, [perfil]);
    const antes = await cofre.db.documentos.toArray();
    await cofre.reembrulhar(PIN, '903817');
    expect(await cofre.db.documentos.toArray()).toEqual(antes);
    await expect(cofre.abrir(PIN)).rejects.toThrow(PinIncorreto);
    const chave = await cofre.abrir('903817');
    expect(await cofre.lerTudo(chave)).toEqual([perfil]);
    await expect(cofre.reembrulhar(PIN, '111333')).rejects.toThrow(PinIncorreto);
  });

  it('uma troca de PIN que falha na gravação mantém o PIN antigo e os documentos', async () => {
    const cofre = novoCofre();
    await cofre.criar(PIN, [perfil]);
    vi.spyOn(cofre.db.meta, 'put').mockRejectedValueOnce(new Error('sem espaço'));
    await expect(cofre.reembrulhar(PIN, '903817')).rejects.toThrow('sem espaço');
    const chave = await cofre.abrir(PIN);
    expect(await cofre.lerTudo(chave)).toEqual([perfil]);
  });

  it('substituirTudo que falha deixa os documentos antigos inteiros', async () => {
    const cofre = novoCofre();
    await cofre.criar(PIN, [perfil]);
    const nova = await cofre.novaChave('903817');
    vi.spyOn(cofre.db.documentos, 'bulkPut').mockRejectedValueOnce(new Error('sem espaço'));
    await expect(cofre.substituirTudo(nova.chave, nova.meta, [documento(1)])).rejects.toThrow('sem espaço');
    const chave = await cofre.abrir(PIN);
    expect(await cofre.lerTudo(chave)).toEqual([perfil]);
  });

  it('substituirTudo troca PIN e documentos, e a chave antiga não grava mais', async () => {
    const cofre = novoCofre();
    const antiga = await cofre.criar(PIN, [perfil]);
    await new Promise((r) => setTimeout(r, 2));
    const nova = await cofre.novaChave('903817');
    await cofre.substituirTudo(nova.chave, nova.meta, [documento(1)]);
    const chave = await cofre.abrir('903817');
    expect(await cofre.lerTudo(chave)).toEqual([documento(1)]);
    await expect(cofre.salvar(antiga, [perfil])).rejects.toThrow(CofreMudou);
  });

  it('apagarTudo remove só o banco do modo', async () => {
    const diario = new BancoCartao(`diario-${++sequencia}`);
    await diario.perfil.put({ nome: 'Ana', lembrete: { ativo: false, horario: '21:00' }, atualizadoEm: T }, 'perfil');
    const nome = `cofre-apagar-${++sequencia}`;
    const cofre = novoCofre(nome);
    await cofre.criar(PIN, [perfil]);

    await cofre.apagarTudo();
    expect(await Dexie.exists(nome)).toBe(false);
    expect(await cofre.existe()).toBe(false);
    expect(await diario.perfil.get('perfil')).toMatchObject({ nome: 'Ana' });
    diario.close();
  });

  it('guarda tentativas, bloqueio e preferências em aberto, com padrões', async () => {
    const cofre = novoCofre();
    await cofre.criar(PIN, [perfil]);
    expect(await cofre.lerTentativas()).toEqual({ erros: 0 });
    expect(await cofre.lerBloqueio()).toEqual({ aoSairMs: 60_000, semUsoMs: 300_000 });
    expect(await cofre.lerPreferencias()).toBeNull();

    await cofre.atualizarTentativas((t) => ({ erros: t.erros + 2 }));
    await cofre.gravarBloqueio({ aoSairMs: 0, semUsoMs: 120_000 });
    await cofre.gravarPreferencias({ ultimoModo: 'terapeuta' });
    expect(await cofre.lerTentativas()).toEqual({ erros: 2 });
    expect(await cofre.lerBloqueio()).toEqual({ aoSairMs: 0, semUsoMs: 120_000 });
    expect(await cofre.lerPreferencias()).toEqual({ ultimoModo: 'terapeuta' });
  });
});
