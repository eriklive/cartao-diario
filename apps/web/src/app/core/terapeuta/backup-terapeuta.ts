import { Injectable, InjectionToken, inject } from '@angular/core';
import { ITERACOES_PBKDF2, gerarBackupCifrado, nomeArquivoBackupTerapeuta, paraDataLocal } from '@cartao/shared/domain';
import { Arquivos, type ResultadoEnvio } from '../plataforma/arquivos';
import { Relogio } from '../relogio';
import { TerapeutaStore } from './terapeuta-store';

/** Só os testes trocam, para não esperar a derivação inteira. */
export const ITERACOES_BACKUP = new InjectionToken<number>('iteracoes-backup', {
  providedIn: 'root',
  factory: () => ITERACOES_PBKDF2,
});

/** Monta o arquivo `.backup` com os documentos abertos e o entrega à pessoa. */
@Injectable({ providedIn: 'root' })
export class BackupTerapeuta {
  private readonly store = inject(TerapeutaStore);
  private readonly relogio = inject(Relogio);
  private readonly arquivos = inject(Arquivos);
  private readonly iteracoes = inject(ITERACOES_BACKUP);

  /**
   * Chame direto de um toque (compartilhar exige). Cancelar não muda a data do
   * último backup. `desistiu` é perguntado antes de entregar o arquivo. Com o
   * modo bloqueado, recusa: sairia um backup sem nada.
   */
  async fazer(senha: string, desistiu: () => boolean = () => false): Promise<ResultadoEnvio> {
    if (!this.store.perfil()) throw new Error('Sem dados abertos para o backup');
    const documentos = this.store.documentos();
    // Preso aos dados abertos agora: o menu de compartilhar pode tirar a pessoa do app e bloquear o modo.
    const registrar = this.store.prepararRegistroDeBackup();
    const agora = this.relogio.agora();
    const texto = await gerarBackupCifrado(documentos, senha, agora, this.iteracoes);
    if (desistiu()) return 'cancelado';
    const arquivo = new File([texto], nomeArquivoBackupTerapeuta(paraDataLocal(agora)), {
      type: 'application/octet-stream',
    });
    const resultado = await this.arquivos.compartilharOuBaixar(arquivo, 'Backup do modo terapeuta');
    if (resultado !== 'cancelado') {
      // O arquivo já saiu: falhar em anotar a data não é falhar o backup.
      await registrar(agora.toISOString()).catch((erro) => console.error('Falha ao anotar o backup', erro));
    }
    return resultado;
  }
}
