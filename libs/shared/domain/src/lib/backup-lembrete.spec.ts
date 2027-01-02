import { readFileSync } from 'node:fs';
import { BACKUP_SCHEMA_VERSION, type Dados } from '@cartao/shared/models';
import { criarBackup, lerBackup } from './backup';
import { gerarIcsLembrete } from './lembrete';

const T = '2026-10-18T21:00:00.000Z';
const idFerir = crypto.randomUUID();

const dados: Dados = {
  perfil: { nome: 'Ana', lembrete: { ativo: true, horario: '21:00' }, atualizadoEm: T },
  comportamentos: [
    {
      id: idFerir,
      tipo: 'impulso',
      chave: 'me-ferir',
      nome: 'Me ferir',
      ordem: 1,
      ativoDesde: '2026-10-01',
      criadoEm: T,
      atualizadoEm: T,
    },
  ],
  dias: [],
  registros: [
    {
      data: '2026-10-18',
      comportamentoId: idFerir,
      intensidade: 0,
      seguiu: true,
      usoHabilidade: 6,
      habilidades: ['tolerancia.tip'],
      criadoEm: T,
      atualizadoEm: T,
    },
  ],
  fechamentos: [],
};

describe('backup', () => {
  it('o identificador do diário vai e volta, sem subir a versão do backup', () => {
    const diarioId = crypto.randomUUID();
    const perfil = { nome: 'Ana', lembrete: { ativo: true, horario: '21:00' }, atualizadoEm: T, diarioId };
    const lido = lerBackup(JSON.stringify(criarBackup({ ...dados, perfil }, new Date(T))));
    expect(lido.ok && lido.backup.dados.perfil?.diarioId).toBe(diarioId);
    expect(BACKUP_SCHEMA_VERSION).toBe(3);
  });

  it('faz a ida e volta, zera "seguiu" sem impulso e não apaga H nem habilidades legados', () => {
    const texto = JSON.stringify(criarBackup(dados, new Date(T)));
    const lido = lerBackup(texto);
    expect(lido.ok).toBe(true);
    if (!lido.ok) return;
    expect(lido.backup.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(lido.backup.dados.perfil?.nome).toBe('Ana');
    expect(lido.backup.dados.registros[0]).toMatchObject({
      intensidade: 0,
      seguiu: false,
      usoHabilidade: 6,
      habilidades: ['tolerancia.tip'],
    });
  });

  it('lê um backup v3 duas vezes com o mesmo resultado', () => {
    const primeiro = lerBackup(JSON.stringify(criarBackup(dados, new Date(T))));
    expect(primeiro.ok).toBe(true);
    if (!primeiro.ok) return;
    expect(primeiro.backup.schemaVersion).toBe(3);
    expect(lerBackup(JSON.stringify(primeiro.backup))).toEqual(primeiro);
  });

  it('recusa arquivos que não são backup', () => {
    expect(lerBackup('não é json')).toEqual({ ok: false, erro: 'Este arquivo não é um backup do Cartão Diário.' });
    expect(lerBackup({ app: 'outro' }).ok).toBe(false);
    expect(lerBackup(JSON.stringify({ app: 'cartao-diario', schemaVersion: 0 })).ok).toBe(false);
  });

  it('avisa quando o backup é de uma versão mais nova', () => {
    const r = lerBackup({ ...criarBackup(dados, new Date(T)), schemaVersion: BACKUP_SCHEMA_VERSION + 1 });
    expect(r).toEqual({ ok: false, erro: expect.stringContaining('versão mais nova') });
  });

  it('recusa backup corrompido ou inconsistente', () => {
    const backup = criarBackup(dados, new Date(T));
    expect(lerBackup({ ...backup, dados: { ...backup.dados, registros: [{ data: 'x' }] } }).ok).toBe(false);
    const orfao = { ...dados.registros[0], comportamentoId: crypto.randomUUID() };
    expect(lerBackup({ ...backup, dados: { ...backup.dados, registros: [orfao] } }).ok).toBe(false);
  });
});

describe('backup v2 → v3', () => {
  /** Backup como o app v2 grava: números e booleanos, sem `null` em impulso e "agiu?". */
  const v2 = () => ({ ...criarBackup(dados, new Date(T)), schemaVersion: 2 });

  it('sobe a versão sem mudar os dados', () => {
    const lido = lerBackup(JSON.stringify(v2()));
    expect(lido.ok).toBe(true);
    if (!lido.ok) return;
    expect(lido.backup.schemaVersion).toBe(3);
    const esperado = lerBackup(criarBackup(dados, new Date(T)));
    expect(esperado.ok && lido.backup.dados).toEqual(esperado.ok && esperado.backup.dados);
  });

  it('lê linha marcada sem nota e "agiu?" sem resposta, sem inventar 0 nem "Não"', () => {
    const backup = criarBackup(
      {
        ...dados,
        registros: [
          { ...dados.registros[0], intensidade: null, seguiu: true },
          { ...dados.registros[0], data: '2026-10-17', intensidade: 3, seguiu: null },
        ],
      },
      new Date(T),
    );
    const lido = lerBackup(JSON.stringify(backup));
    expect(lido.ok).toBe(true);
    if (!lido.ok) return;
    expect(lido.backup.dados.registros.map((r) => [r.intensidade, r.seguiu])).toEqual([
      [null, null],
      [3, null],
    ]);
  });
});

describe('backup v1 → v2', () => {
  /** Backup gerado pelo app na versão 1 (antes de H e habilidades serem do dia). */
  const v1 = JSON.parse(readFileSync(new URL('./fixtures/backup-v1.json', import.meta.url), 'utf8'));

  it('migra o backup v1 real: DEAR MAN, legado preservado e aviso pendente', () => {
    const lido = lerBackup(JSON.stringify(v1));
    expect(lido.ok).toBe(true);
    if (!lido.ok) return;
    const { dados: d } = lido.backup;
    expect(lido.backup.schemaVersion).toBe(3);
    expect(d.perfil?.avisoNomesHabilidades).toBe('pendente');
    expect(d.registros.map((r) => [r.usoHabilidade, r.habilidades])).toEqual([
      [5, ['interpessoal.dear-man', 'tolerancia.tip']],
      [2, []],
      [0, []],
    ]);
    expect(d.dias).toEqual(v1.dados.dias);
    expect(d.comportamentos).toEqual(v1.dados.comportamentos);
  });

  it('não apaga DEAR e MAN de um registro com H 2: vira um único DEAR MAN', () => {
    const backup = structuredClone(v1);
    backup.dados.registros[0].usoHabilidade = 2;
    backup.dados.registros[0].habilidades = ['interpessoal.dear', 'interpessoal.man'];
    const lido = lerBackup(backup);
    expect(lido.ok).toBe(true);
    if (!lido.ok) return;
    expect(lido.backup.schemaVersion).toBe(3);
    expect(lido.backup.dados.registros[0]).toMatchObject({ usoHabilidade: 2, habilidades: ['interpessoal.dear-man'] });
    expect(lido.backup.dados.perfil?.avisoNomesHabilidades).toBe('pendente');
  });

  it('canoniza as habilidades dos dias também', () => {
    const backup = structuredClone(v1);
    backup.dados.dias[0].habilidades = ['interpessoal.man'];
    const lido = lerBackup(backup);
    expect(lido.ok && lido.backup.dados.dias[0].habilidades).toEqual(['interpessoal.dear-man']);
  });

  it('não marca o aviso sem registros, nem por cima de um aviso já dispensado', () => {
    const vazio = structuredClone(v1);
    vazio.dados.registros = [];
    const semRegistros = lerBackup(vazio);
    expect(semRegistros.ok && semRegistros.backup.dados.perfil?.avisoNomesHabilidades).toBeUndefined();

    const dispensado = structuredClone(v1);
    dispensado.dados.perfil.avisoNomesHabilidades = 'dispensado';
    const lido = lerBackup(dispensado);
    expect(lido.ok && lido.backup.dados.perfil?.avisoNomesHabilidades).toBe('dispensado');

    const semPerfil = structuredClone(v1);
    semPerfil.dados.perfil = null;
    const lidoSemPerfil = lerBackup(semPerfil);
    expect(lidoSemPerfil.ok && lidoSemPerfil.backup.dados.perfil).toBeNull();
  });

  it('migrar e ler de novo dá o mesmo resultado', () => {
    const primeiro = lerBackup(JSON.stringify(v1));
    expect(primeiro.ok).toBe(true);
    if (!primeiro.ok) return;
    expect(lerBackup(JSON.stringify(primeiro.backup))).toEqual(primeiro);
  });

  it('recusa backup v4 com a mensagem de versão mais nova', () => {
    expect(lerBackup({ ...v1, schemaVersion: 4 })).toEqual({
      ok: false,
      erro: 'Este backup foi feito por uma versão mais nova do app. Atualize o app e tente de novo.',
    });
  });
});

describe('lembrete', () => {
  it('gera um evento diário no horário local', () => {
    const ics = gerarIcsLembrete({
      horario: '21:30',
      inicio: '2026-10-20',
      url: 'https://cartao.example/hoje',
      agora: new Date(T),
    });
    expect(ics).toContain('DTSTART:20261020T213000\r\n');
    expect(ics).toContain('RRULE:FREQ=DAILY\r\n');
    expect(ics).toContain('DTSTAMP:20261018T210000Z\r\n');
    expect(ics).toContain('DESCRIPTION:Hora de registrar como foi o dia.\\nhttps://cartao.example/hoje');
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
});
