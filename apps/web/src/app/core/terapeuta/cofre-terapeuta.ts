import Dexie, { type Table } from 'dexie';
import {
  ConfigBloqueioSchema,
  MetaCofreSchema,
  PreferenciasModoSchema,
  TentativasSchema,
  type ConfigBloqueio,
  type DocumentoBase,
  type MetaCofre,
  type PreferenciasModo,
  type Tentativas,
} from '@cartao/shared/models';
import {
  ITERACOES_PBKDF2,
  cifrarJson,
  deBase64,
  decifrarJson,
  derivarChave,
  desembrulharChave,
  embrulharChave,
  gerarChaveDados,
  gerarSal,
  paraBase64,
  semTentativas,
  type Cifrado,
} from '@cartao/shared/domain';

/** Nome do banco do modo, separado do diário (`cartao-diario`). É também o nome do canal entre abas. */
export const NOME_BANCO_TERAPEUTA = 'cartao-diario-terapeuta';

export type MensagemDoModo = 'mudou' | 'bloquear';

/** Já existe um modo neste aparelho (ex.: criado em outra aba). */
export class ModoJaExiste extends Error {
  override readonly name = 'ModoJaExiste';
}

/** O modo foi apagado ou substituído (outra aba): a chave em memória não vale mais. */
export class CofreMudou extends Error {
  override readonly name = 'CofreMudou';
}

interface DocumentoCifrado extends Cifrado {
  id: string;
}

const COFRE = 'cofre';
const TENTATIVAS = 'tentativas';
const BLOQUEIO = 'bloqueio';
const PREFERENCIAS = 'preferencias';

const aad = (id: string) => `cd-terapeuta/v1/${id}`;

export class BancoTerapeuta extends Dexie {
  meta!: Table<unknown, string>;
  documentos!: Table<DocumentoCifrado, string>;

  constructor(nome: string) {
    super(nome);
    // Sem índice por tipo, data ou nome: tudo isso fica dentro do cifrado.
    // Novas versões entram aqui com .upgrade(); nunca altere uma versão publicada.
    this.version(1).stores({ meta: '', documentos: 'id' });
  }
}

/**
 * Armazenamento cifrado do modo terapeuta. Regra: cifrar, decifrar e derivar
 * sempre **fora** das transações do Dexie (um await de `crypto.subtle` dentro
 * delas encerra a transação do IndexedDB).
 */
export class CofreTerapeuta {
  private banco: BancoTerapeuta | null = null;
  private canal: BroadcastChannel | null = null;
  /** De qual cofre veio cada chave de dados, para não gravar com a chave de um cofre que já foi trocado. */
  private readonly origens = new WeakMap<CryptoKey, string>();
  private readonly aoDesatualizar = new Set<() => void>();
  private readonly ouvintes = new Set<(mensagem: MensagemDoModo) => void>();

  constructor(
    private readonly iteracoes: number = ITERACOES_PBKDF2,
    private readonly nome: string = NOME_BANCO_TERAPEUTA,
  ) {
    if (typeof BroadcastChannel !== 'undefined') {
      this.canal = new BroadcastChannel(nome);
      this.canal.onmessage = (e: MessageEvent<MensagemDoModo>) => {
        for (const fn of this.ouvintes) fn(e.data);
      };
    }
  }

  /** O banco, aberto na primeira necessidade. */
  get db(): BancoTerapeuta {
    if (this.banco) return this.banco;
    const banco = new BancoTerapeuta(this.nome);
    const soltar = () => {
      banco.close();
      if (this.banco === banco) this.banco = null;
    };
    // Outra aba apagou o banco ou abriu uma versão mais nova: fecha para não travá-la.
    banco.on('versionchange', (evento) => {
      soltar();
      if (evento.newVersion) for (const fn of this.aoDesatualizar) fn();
    });
    banco.on('blocked', (evento) => {
      console.warn('Atualização do banco do modo bloqueada por outra aba aberta', evento);
      for (const fn of this.aoDesatualizar) fn();
    });
    return (this.banco = banco);
  }

  /* Outras abas */

  escutar(fn: (mensagem: MensagemDoModo) => void): () => void {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }

  escutarDesatualizado(fn: () => void): () => void {
    this.aoDesatualizar.add(fn);
    return () => this.aoDesatualizar.delete(fn);
  }

  avisar(mensagem: MensagemDoModo): void {
    this.canal?.postMessage(mensagem);
  }

  /** Fecha o banco e o canal (fim da instância). */
  fechar(): void {
    this.banco?.close();
    this.banco = null;
    this.canal?.close();
    this.canal = null;
  }

  /* Cofre */

  /** Não cria o banco: quem nunca ativou o modo continua sem ele. */
  async existe(): Promise<boolean> {
    if (!(await Dexie.exists(this.nome))) return false;
    return (await this.db.meta.get(COFRE)) !== undefined;
  }

  /** Chave de dados nova, já embrulhada pelo PIN. Não grava nada. */
  async novaChave(pin: string): Promise<{ meta: MetaCofre; chave: CryptoKey }> {
    const sal = gerarSal();
    const kek = await derivarChave(pin, sal, this.iteracoes);
    const dados = await gerarChaveDados();
    const embrulhada = await embrulharChave(dados, kek);
    const meta: MetaCofre = {
      versao: 1,
      kdf: { alg: 'PBKDF2-SHA256', iteracoes: this.iteracoes, sal: paraBase64(sal) },
      chaveEmbrulhada: { iv: paraBase64(embrulhada.iv), dados: paraBase64(embrulhada.dados) },
      criadoEm: new Date().toISOString(),
    };
    // Na memória, só a versão não extraível.
    const chave = await desembrulharChave(embrulhada, kek);
    this.origens.set(chave, meta.criadoEm);
    return { meta, chave };
  }

  async criar(pin: string, documentosIniciais: DocumentoBase[]): Promise<CryptoKey> {
    if (await this.existe()) throw new ModoJaExiste();
    const { meta, chave } = await this.novaChave(pin);
    const cifrados = await this.cifrar(chave, documentosIniciais);
    const db = this.db;
    await db.transaction('rw', db.meta, db.documentos, async () => {
      if ((await db.meta.get(COFRE)) !== undefined) throw new ModoJaExiste();
      await db.documentos.clear();
      await db.meta.put(meta, COFRE);
      await db.documentos.bulkPut(cifrados);
    });
    this.avisar('mudou');
    return chave;
  }

  /** Chave de dados não extraível. PIN errado lança `PinIncorreto`. */
  async abrir(pin: string): Promise<CryptoKey> {
    const meta = await this.lerMeta();
    const chave = await this.desembrulhar(meta, pin);
    this.origens.set(chave, meta.criadoEm);
    return chave;
  }

  /** Documentos de tipo desconhecido voltam como estão. */
  async lerTudo(chave: CryptoKey): Promise<DocumentoBase[]> {
    const cifrados = await this.db.documentos.toArray();
    return Promise.all(cifrados.map(async (c) => (await decifrarJson(chave, c, aad(c.id))) as DocumentoBase));
  }

  /** Grava (e apaga `idsRemovidos`) numa só transação. */
  async salvar(chave: CryptoKey, documentos: DocumentoBase[], idsRemovidos: string[] = []): Promise<void> {
    const cifrados = await this.cifrar(chave, documentos);
    const db = this.db;
    await db.transaction('rw', db.meta, db.documentos, async () => {
      const meta = (await db.meta.get(COFRE)) as MetaCofre | undefined;
      if (!meta || meta.criadoEm !== this.origens.get(chave)) throw new CofreMudou();
      if (idsRemovidos.length) await db.documentos.bulkDelete(idsRemovidos);
      if (cifrados.length) await db.documentos.bulkPut(cifrados);
    });
    this.avisar('mudou');
  }

  async remover(ids: string[]): Promise<void> {
    await this.db.documentos.bulkDelete(ids);
    this.avisar('mudou');
  }

  /** Restauração: troca a chave e todos os documentos, atomicamente. */
  async substituirTudo(chave: CryptoKey, metaNova: MetaCofre, documentos: DocumentoBase[]): Promise<void> {
    const meta = MetaCofreSchema.parse(metaNova);
    const cifrados = await this.cifrar(chave, documentos);
    const db = this.db;
    await db.transaction('rw', db.meta, db.documentos, async () => {
      await db.documentos.clear();
      await db.documentos.bulkPut(cifrados);
      await db.meta.put(meta, COFRE);
    });
    this.origens.set(chave, meta.criadoEm);
    this.avisar('mudou');
  }

  /** Troca o PIN: só `meta.cofre` muda; a chave de dados e os documentos ficam. */
  async reembrulhar(pinAtual: string, pinNovo: string): Promise<void> {
    const meta = await this.lerMeta();
    const chaveDados = await this.desembrulhar(meta, pinAtual, true);
    const sal = gerarSal();
    const kek = await derivarChave(pinNovo, sal, this.iteracoes);
    const embrulhada = await embrulharChave(chaveDados, kek);
    const nova: MetaCofre = {
      ...meta,
      kdf: { alg: 'PBKDF2-SHA256', iteracoes: this.iteracoes, sal: paraBase64(sal) },
      chaveEmbrulhada: { iv: paraBase64(embrulhada.iv), dados: paraBase64(embrulhada.dados) },
    };
    const db = this.db;
    await db.transaction('rw', db.meta, async () => {
      const atual = (await db.meta.get(COFRE)) as MetaCofre | undefined;
      if (!atual || atual.chaveEmbrulhada.dados !== meta.chaveEmbrulhada.dados) throw new CofreMudou();
      await db.meta.put(nova, COFRE);
    });
    this.avisar('mudou');
  }

  /** Apaga só o banco do modo. */
  async apagarTudo(): Promise<void> {
    this.banco?.close();
    this.banco = null;
    await Dexie.delete(this.nome);
  }

  /* Em aberto, sem dado de paciente */

  async lerTentativas(): Promise<Tentativas> {
    const lido = TentativasSchema.safeParse(await this.db.meta.get(TENTATIVAS));
    return lido.success ? lido.data : semTentativas();
  }

  /** Lê, muda e grava numa transação: o contador é um só para todas as abas. */
  async atualizarTentativas(mudar: (atual: Tentativas) => Tentativas): Promise<Tentativas> {
    const db = this.db;
    return db.transaction('rw', db.meta, async () => {
      const lido = TentativasSchema.safeParse(await db.meta.get(TENTATIVAS));
      const atual = lido.success ? lido.data : semTentativas();
      const nova = mudar(atual);
      // Sem mudança, não grava: com o armazenamento cheio, o PIN ainda precisa ser testado.
      if (JSON.stringify(nova) !== JSON.stringify(atual)) await db.meta.put(nova, TENTATIVAS);
      return nova;
    });
  }

  async gravarTentativas(tentativas: Tentativas): Promise<void> {
    await this.db.meta.put(tentativas, TENTATIVAS);
  }

  async lerBloqueio(): Promise<ConfigBloqueio> {
    const lido = ConfigBloqueioSchema.safeParse((await this.db.meta.get(BLOQUEIO)) ?? {});
    return lido.success ? lido.data : ConfigBloqueioSchema.parse({});
  }

  async gravarBloqueio(config: ConfigBloqueio): Promise<void> {
    await this.db.meta.put(ConfigBloqueioSchema.parse(config), BLOQUEIO);
  }

  async lerPreferencias(): Promise<PreferenciasModo | null> {
    const lido = PreferenciasModoSchema.safeParse(await this.db.meta.get(PREFERENCIAS));
    return lido.success ? lido.data : null;
  }

  async gravarPreferencias(preferencias: PreferenciasModo): Promise<void> {
    await this.db.meta.put(PreferenciasModoSchema.parse(preferencias), PREFERENCIAS);
  }

  /* Interno */

  private async lerMeta(): Promise<MetaCofre> {
    const meta = MetaCofreSchema.safeParse(await this.db.meta.get(COFRE));
    if (!meta.success) throw new CofreMudou();
    return meta.data;
  }

  private async desembrulhar(meta: MetaCofre, pin: string, extraivel = false): Promise<CryptoKey> {
    const kek = await derivarChave(pin, deBase64(meta.kdf.sal), meta.kdf.iteracoes);
    const { iv, dados } = meta.chaveEmbrulhada;
    return desembrulharChave({ iv: deBase64(iv), dados: deBase64(dados).buffer }, kek, extraivel);
  }

  private cifrar(chave: CryptoKey, documentos: DocumentoBase[]): Promise<DocumentoCifrado[]> {
    return Promise.all(documentos.map(async (d) => ({ id: d.id, ...(await cifrarJson(chave, d, aad(d.id))) })));
  }
}
