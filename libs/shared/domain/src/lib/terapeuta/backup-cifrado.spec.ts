import { CabecalhoBackupTerapeutaSchema, type DocumentoBase } from '@cartao/shared/models';
import {
  TEXTO_BACKUP_NAO_ABRIU,
  TEXTO_BACKUP_VERSAO_NOVA,
  TEXTO_NAO_E_BACKUP_TERAPEUTA,
  abrirBackupCifrado,
  backupTerapeutaPendente,
  gerarBackupCifrado,
  identificarArquivo,
  nomeArquivoBackupTerapeuta,
  senhaPodeSerPin,
  validarSenhaBackup,
} from './backup-cifrado';

const RAPIDO = 1000;
const SENHA = 'uma frase bem comprida';
const AGORA = new Date('2026-10-18T21:00:00.000Z');
const carimbo = { criadoEm: AGORA.toISOString(), atualizadoEm: AGORA.toISOString() };

const DOCUMENTOS: DocumentoBase[] = [
  { id: 'p1', tipo: 'paciente', ...carimbo, nome: 'Ana Paula', contatos: [{ telefone: '98765-4321' }] },
  { id: 'p2', tipo: 'paciente', ...carimbo, removidoEm: AGORA.toISOString(), nome: 'Beto' },
  { id: 'x1', tipo: 'tipo-do-futuro', ...carimbo, campo: { qualquer: 1 } },
];

const gerar = () => gerarBackupCifrado(DOCUMENTOS, SENHA, AGORA, RAPIDO);
const abrir = (texto: string, senha = SENHA) => abrirBackupCifrado(texto, senha, RAPIDO);

describe('backup cifrado do modo', () => {
  it('a mesma senha devolve os mesmos documentos, com data e número de pacientes', async () => {
    const aberto = await abrir(await gerar());
    expect(aberto).toEqual({
      ok: true,
      conteudo: { exportadoEm: AGORA.toISOString(), documentos: DOCUMENTOS },
      resumo: { exportadoEm: AGORA.toISOString(), pacientes: 1 },
    });
  });

  it('o arquivo não mostra nome, telefone, tipo nem contagem', async () => {
    const texto = await gerar();
    for (const trecho of ['Ana Paula', '98765-4321', 'paciente', 'documentos', 'exportadoEm', '2026']) {
      expect(texto).not.toContain(trecho);
    }
    expect(Object.keys(JSON.parse(texto))).toEqual(['app', 'formato', 'kdf', 'cifra', 'dados']);
  });

  it('senha errada ou um byte alterado: o mesmo erro', async () => {
    const texto = await gerar();
    await expect(abrir(texto, 'outra frase comprida')).resolves.toEqual({ ok: false, erro: TEXTO_BACKUP_NAO_ABRIU });
    const arquivo = JSON.parse(texto);
    const primeiro = arquivo.dados[0] === 'A' ? 'B' : 'A';
    await expect(abrir(JSON.stringify({ ...arquivo, dados: primeiro + arquivo.dados.slice(1) }))).resolves.toEqual({
      ok: false,
      erro: TEXTO_BACKUP_NAO_ABRIU,
    });
  });

  it('identifica o arquivo só pelo cabeçalho', async () => {
    const texto = await gerar();
    expect(identificarArquivo(texto, RAPIDO)).toBe('backup-terapeuta');
    const futuro = JSON.stringify({ ...JSON.parse(texto), formato: 2 });
    expect(identificarArquivo(futuro, RAPIDO)).toBe('versao-nova');
    await expect(abrir(futuro)).resolves.toEqual({ ok: false, erro: TEXTO_BACKUP_VERSAO_NOVA });
    expect(identificarArquivo('{"app":"cartao-diario","schemaVersion":3}')).toBe('backup-diario');
    for (const lixo of ['', 'não é json', 'null', '[1]', '{"app":"outro"}', '{"app":"cartao-diario-terapeuta"}']) {
      expect(identificarArquivo(lixo)).toBe('desconhecido');
    }
    await expect(abrir('lixo')).resolves.toEqual({ ok: false, erro: TEXTO_NAO_E_BACKUP_TERAPEUTA });
  });

  it('recusa cabeçalho que enfraqueça ou trave a derivação, e sal ou IV de outro tamanho', async () => {
    const arquivo = JSON.parse(await gerarBackupCifrado(DOCUMENTOS, SENHA, AGORA, 100_000));
    expect(CabecalhoBackupTerapeutaSchema.safeParse(arquivo).success).toBe(true);
    const variantes = [
      { kdf: { ...arquivo.kdf, iteracoes: 1 } },
      { kdf: { ...arquivo.kdf, iteracoes: 2_000_000_000 } },
      { kdf: { ...arquivo.kdf, sal: 'AAAA' } },
      { cifra: { alg: 'AES-GCM', iv: 'AAAA' } },
    ];
    for (const v of variantes) {
      expect(identificarArquivo(JSON.stringify({ ...arquivo, ...v }))).toBe('desconhecido');
    }
  });

  it('senha: mínimo de 12 e repetição igual', () => {
    expect(validarSenhaBackup('', '')).toEqual({ faltam: 12 });
    expect(validarSenhaBackup('oito car', 'oito car')).toEqual({ faltam: 4 });
    expect(validarSenhaBackup('😀'.repeat(6), '😀'.repeat(6))).toEqual({ faltam: 6 });
    expect(validarSenhaBackup(SENHA, `${SENHA}x`)).toBe('diferentes');
    expect(validarSenhaBackup(SENHA, SENHA)).toBeNull();
  });

  it('só 12 dígitos podem ser o PIN', () => {
    expect(senhaPodeSerPin('482915730264')).toBe(true);
    for (const s of ['4829157302641', '48291573026', '48291573026a', SENHA]) expect(senhaPodeSerPin(s)).toBe(false);
  });

  it('o nome do arquivo só leva a data', () => {
    expect(nomeArquivoBackupTerapeuta('2026-10-18')).toBe('cartao-diario-terapeuta-2026-10-18.backup');
  });
});

describe('lembrete de backup do modo', () => {
  const ativado = '2026-10-01T15:00:00.000Z';
  const mudou = '2026-10-02T15:00:00.000Z';
  const sem = 'Você ainda não fez backup cifrado. Faça um para não perder registros.';

  it('sem backup: 7 dias desde a ativação, com mudança', () => {
    const marcas = { ativadoEm: ativado, ultimaMudancaEm: mudou };
    expect(backupTerapeutaPendente(marcas, '2026-10-07')).toBeNull();
    expect(backupTerapeutaPendente(marcas, '2026-10-08')).toBe(sem);
    expect(backupTerapeutaPendente({ ...marcas, ultimaMudancaEm: ativado }, '2026-10-30')).toBeNull();
  });

  it('com backup: 7 dias desde ele e mudança depois dele', () => {
    const marcas = { ativadoEm: ativado, ultimoBackupEm: '2026-10-10T15:00:00.000Z', ultimaMudancaEm: mudou };
    expect(backupTerapeutaPendente(marcas, '2026-10-30')).toBeNull();
    const depois = { ...marcas, ultimaMudancaEm: '2026-10-11T15:00:00.000Z' };
    expect(backupTerapeutaPendente(depois, '2026-10-16')).toBeNull();
    expect(backupTerapeutaPendente(depois, '2026-10-19')).toBe(
      'Você tem mudanças desde o último backup, há 9 dias. Faça um backup para não perder registros.',
    );
  });
});
