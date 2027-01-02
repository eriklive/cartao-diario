import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { abrirBackupCifrado } from '@cartao/shared/domain';
import { Arquivos, type ResultadoEnvio } from '../plataforma/arquivos';
import { Relogio } from '../relogio';
import { BackupTerapeuta, ITERACOES_BACKUP } from './backup-terapeuta';
import { TerapeutaStore } from './terapeuta-store';

const AGORA = new Date('2026-10-18T21:00:00.000Z');
const SENHA = 'uma frase bem comprida';
const documento = {
  id: 'p1',
  tipo: 'paciente',
  criadoEm: AGORA.toISOString(),
  atualizadoEm: AGORA.toISOString(),
  nome: 'Ana Paula',
};

function montar(resultado: ResultadoEnvio, documentos = [documento]) {
  const registrar = vi.fn(() => Promise.resolve());
  const arquivos = { compartilharOuBaixar: vi.fn((_a: File, _t: string) => Promise.resolve(resultado)) };
  TestBed.configureTestingModule({
    providers: [
      { provide: Arquivos, useValue: arquivos },
      { provide: ITERACOES_BACKUP, useValue: 1000 },
      { provide: Relogio, useValue: { agora: () => AGORA } },
      {
        provide: TerapeutaStore,
        useValue: {
          documentos: signal(documentos),
          perfil: signal(documentos.length ? { id: 'perfil' } : null),
          prepararRegistroDeBackup: () => registrar,
        },
      },
    ],
  });
  return { servico: TestBed.inject(BackupTerapeuta), arquivos, registrar };
}

describe('BackupTerapeuta', () => {
  it('entrega o arquivo cifrado, com nome sem paciente, e anota a data', async () => {
    const t = montar('baixado');
    await expect(t.servico.fazer(SENHA)).resolves.toBe('baixado');
    const [arquivo] = t.arquivos.compartilharOuBaixar.mock.calls[0];
    expect(arquivo.name).toBe('cartao-diario-terapeuta-2026-10-18.backup');
    expect(arquivo.type).toBe('application/octet-stream');
    const texto = await arquivo.text();
    expect(texto).not.toContain('Ana Paula');
    await expect(abrirBackupCifrado(texto, SENHA, 1000)).resolves.toMatchObject({ ok: true });
    expect(t.registrar).toHaveBeenCalledWith(AGORA.toISOString());
  });

  it('com o modo bloqueado (sem documentos), não gera arquivo', async () => {
    const t = montar('baixado', []);
    await expect(t.servico.fazer(SENHA)).rejects.toThrow();
    expect(t.arquivos.compartilharOuBaixar).not.toHaveBeenCalled();
  });

  it('quem desistiu durante a cifragem não recebe o arquivo', async () => {
    const t = montar('baixado');
    await expect(t.servico.fazer(SENHA, () => true)).resolves.toBe('cancelado');
    expect(t.arquivos.compartilharOuBaixar).not.toHaveBeenCalled();
    expect(t.registrar).not.toHaveBeenCalled();
  });

  it('cancelar o compartilhar não muda a data', async () => {
    const t = montar('cancelado');
    await expect(t.servico.fazer(SENHA)).resolves.toBe('cancelado');
    expect(t.registrar).not.toHaveBeenCalled();
  });
});
