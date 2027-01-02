import { Injectable, InjectionToken } from '@angular/core';
import { ID_PERFIL_TERAPEUTA, ITERACOES_MINIMAS_BACKUP, type ConteudoBackupTerapeuta } from '@cartao/shared/models';
import type { DocumentoBase } from '@cartao/shared/models';
import { validarDocumento } from './terapeuta-store';

/** Só os testes trocam, para abrir arquivos gerados com poucas iterações. */
export const ITERACOES_MINIMAS_RESTAURACAO = new InjectionToken<number>('iteracoes-minimas-restauracao', {
  providedIn: 'root',
  factory: () => ITERACOES_MINIMAS_BACKUP,
});

export interface ArquivoEscolhido {
  nome: string;
  texto: string;
}

/** Um backup do modo passa de 20 MB só com anos de registros; acima disto, não é nosso. */
export const TAMANHO_MAXIMO_BACKUP_TERAPEUTA = 50 * 1024 * 1024;

/** Leva o arquivo já lido de outra tela até a restauração. Só na memória, e é consumido uma vez. */
@Injectable({ providedIn: 'root' })
export class ArquivoParaRestaurar {
  private arquivo: ArquivoEscolhido | null = null;

  guardar(arquivo: ArquivoEscolhido): void {
    this.arquivo = arquivo;
  }

  retirar(): ArquivoEscolhido | null {
    const arquivo = this.arquivo;
    this.arquivo = null;
    return arquivo;
  }
}

/**
 * Os documentos como serão gravados, ou `null` se algum não tem o formato que o
 * app conhece ou falta o perfil. O conteúdo é o do backup, então a data dele
 * passa a ser a do último backup.
 */
export function documentosRestaurados(conteudo: ConteudoBackupTerapeuta): DocumentoBase[] | null {
  try {
    const documentos = conteudo.documentos.map(validarDocumento);
    if (!documentos.some((d) => d.id === ID_PERFIL_TERAPEUTA)) return null;
    return documentos.map((d) => (d.id === ID_PERFIL_TERAPEUTA ? { ...d, ultimoBackupEm: conteudo.exportadoEm } : d));
  } catch {
    return null;
  }
}
