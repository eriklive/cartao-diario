import { Injectable, inject } from '@angular/core';
import { identificarArquivo, lerBackup, nomeArquivoBackup, type LeituraBackup } from '@cartao/shared/domain';
import { CartaoStore } from '../dados/cartao-store';
import type { ArquivoEscolhido } from '../terapeuta/restauracao';
import { Arquivos, type ResultadoEnvio } from './arquivos';

const TAMANHO_MAXIMO = 20 * 1024 * 1024;

/** `doModo`: o arquivo é um backup do modo terapeuta e segue para a restauração dele. */
export type LeituraArquivo = LeituraBackup | { ok: false; erro: string; doModo: ArquivoEscolhido };

@Injectable({ providedIn: 'root' })
export class Backups {
  private readonly store = inject(CartaoStore);
  private readonly arquivos = inject(Arquivos);

  /** Chame direto do toque: o menu de compartilhar abre antes de qualquer espera. */
  async salvar(): Promise<ResultadoEnvio> {
    const backup = this.store.montarBackup();
    const arquivo = new File([JSON.stringify(backup, null, 2)], nomeArquivoBackup(this.store.hoje()), {
      type: 'application/json',
    });
    const resultado = await this.arquivos.compartilharOuBaixar(arquivo, 'Backup do Cartão Diário');
    if (resultado !== 'cancelado') await this.store.registrarBackup(backup);
    return resultado;
  }

  async ler(arquivo: File): Promise<LeituraArquivo> {
    if (arquivo.size > TAMANHO_MAXIMO)
      return { ok: false, erro: 'Este arquivo é grande demais para ser um backup do Cartão Diário.' };
    try {
      const texto = await arquivo.text();
      const tipo = identificarArquivo(texto);
      if (tipo === 'backup-terapeuta' || tipo === 'versao-nova') {
        return { ok: false, erro: 'Este é um backup do modo terapeuta.', doModo: { nome: arquivo.name, texto } };
      }
      return lerBackup(texto);
    } catch {
      return { ok: false, erro: 'Não foi possível ler o arquivo.' };
    }
  }
}
