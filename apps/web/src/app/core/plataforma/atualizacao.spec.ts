import { TestBed } from '@angular/core/testing';
import { SwUpdate } from '@angular/service-worker';
import { Avisos } from '../../ui/avisos';
import { CartaoRepository, type MotivoDesatualizado } from '../dados/cartao-repository';
import { Atualizacao } from './atualizacao';

function iniciar() {
  let avisar: (motivo: MotivoDesatualizado) => void = () => undefined;
  const repo = {
    escutarDesatualizado: (fn: (motivo: MotivoDesatualizado) => void) => {
      avisar = fn;
      return { unsubscribe: () => undefined };
    },
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: SwUpdate, useValue: { isEnabled: false } },
      { provide: CartaoRepository, useValue: repo },
    ],
  });
  TestBed.inject(Atualizacao).iniciar();
  return { avisos: TestBed.inject(Avisos), avisar: (m: MotivoDesatualizado) => avisar(m) };
}

describe('Atualizacao', () => {
  it('pede para recarregar, uma vez, quando outra janela atualiza o banco', () => {
    const { avisos, avisar } = iniciar();
    expect(avisos.lista()).toEqual([]);

    avisar('desatualizado');
    avisar('desatualizado');
    expect(avisos.lista()).toHaveLength(1);
    expect(avisos.lista()[0]).toMatchObject({
      texto: 'O app foi atualizado em outra janela. Recarregue para continuar.',
      acao: { rotulo: 'Recarregar' },
    });
  });

  it('na janela que está atualizando, pede para fechar as outras (uma vez, sem "Recarregar")', () => {
    const { avisos, avisar } = iniciar();
    avisar('bloqueado');
    avisar('bloqueado');
    expect(avisos.lista()).toHaveLength(1);
    expect(avisos.lista()[0].texto).toBe('Feche as outras janelas do app para terminar a atualização.');
    expect(avisos.lista()[0].acao).toBeUndefined();
  });
});
