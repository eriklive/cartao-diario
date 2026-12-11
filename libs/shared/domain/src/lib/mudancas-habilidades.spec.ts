import type { ModuloHabilidades } from '@cartao/shared/models';
import { mudancasHabilidades } from './mudancas-habilidades';

describe('mudancasHabilidades', () => {
  it('lista os nomes novos a partir de nomesAntigos, na ordem do catálogo', () => {
    expect(mudancasHabilidades().nomesNovos.map((n) => `${n.de} → ${n.para}`)).toEqual([
      'DEAR + MAN → DEAR MAN',
      'Dialéticas → Dialética',
      'Reforço comportamental → Aumentar o comportamento',
      'Punição comportamental → Diminuir o comportamento',
      'Verificação dos fatos → Verificar os fatos',
      'Melhore o Momento → IMPROVE',
      'Atenção aos pensamentos → Mindfulness dos pensamentos',
    ]);
    expect(mudancasHabilidades().nomesNovos[0].idioma).toBe('en');
  });

  it('lista as 6 habilidades novas', () => {
    expect(mudancasHabilidades().novas.map((h) => h.nome)).toEqual([
      'Bondade amorosa',
      'Autovalidação',
      'Acumular emoções positivas',
      'STOP',
      'Prós e contras',
      'Voltar a mente',
    ]);
  });

  it('acompanha o catálogo que receber', () => {
    const catalogo: ModuloHabilidades[] = [
      {
        id: 'm',
        nome: 'M',
        habilidades: [
          { id: 'm.a', nome: 'A nova', moduloId: 'm', apelidos: [], nomesAntigos: ['A velha'] },
          { id: 'm.b', nome: 'B', moduloId: 'm', apelidos: [], nova: true },
          { id: 'm.c', nome: 'C', moduloId: 'm', apelidos: [] },
        ],
      },
    ];
    expect(mudancasHabilidades(catalogo)).toEqual({
      nomesNovos: [{ de: 'A velha', para: 'A nova', idioma: undefined }],
      novas: [catalogo[0].habilidades[1]],
    });
  });
});
