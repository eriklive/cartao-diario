import { TestBed } from '@angular/core/testing';
import { SwUpdate } from '@angular/service-worker';
import { Avisos } from '../../ui/avisos';
import { CartaoRepository } from '../dados/cartao-repository';
import { Atualizacao } from './atualizacao';

describe('Atualizacao', () => {
  it('pede para recarregar, uma vez, quando outra janela atualiza o banco', () => {
    let desatualizar = () => undefined as void;
    const repo = {
      escutarDesatualizado: (fn: () => void) => {
        desatualizar = fn;
        return { unsubscribe: () => undefined };
      },
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: SwUpdate, useValue: { isEnabled: false } },
        { provide: CartaoRepository, useValue: repo },
      ],
    });
    TestBed.inject(Atualizacao).iniciar();
    const avisos = TestBed.inject(Avisos);
    expect(avisos.lista()).toEqual([]);

    desatualizar();
    desatualizar();
    expect(avisos.lista()).toHaveLength(1);
    expect(avisos.lista()[0]).toMatchObject({
      texto: 'O app foi atualizado em outra janela. Recarregue para continuar.',
      acao: { rotulo: 'Recarregar' },
    });
  });
});
