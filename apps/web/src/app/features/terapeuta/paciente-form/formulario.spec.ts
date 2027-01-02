import { MENSAGENS_PACIENTE } from '@cartao/shared/models';
import {
  camposDoForm,
  contatoVazio,
  errosDoForm,
  formVazio,
  temConteudo,
  temErros,
  type ContatoForm,
} from './formulario';

const HOJE = '2026-10-18';
const contato = (dados: Partial<ContatoForm>): ContatoForm => ({ ...contatoVazio(), ...dados });

describe('formulário da ficha', () => {
  it('aceita só o apelido', () => {
    const form = { ...formVazio(), nome: '  Ana  ' };
    expect(temErros(errosDoForm(form, HOJE))).toBe(false);
    expect(camposDoForm(form)).toEqual({ nome: 'Ana', inicioEm: undefined, observacao: undefined, contatos: [] });
  });

  it('diz qual é o problema do nome e da data', () => {
    expect(errosDoForm(formVazio(), HOJE).nome).toBe(MENSAGENS_PACIENTE.semNome);
    expect(errosDoForm({ ...formVazio(), nome: '   ' }, HOJE).nome).toBe(MENSAGENS_PACIENTE.tamanhoNome);
    expect(errosDoForm({ ...formVazio(), inicioEm: '2026-10-19' }, HOJE).inicioEm).toBe(
      MENSAGENS_PACIENTE.inicioFuturo,
    );
    expect(errosDoForm({ ...formVazio(), inicioEm: HOJE }, HOJE).inicioEm).toBeUndefined();
  });

  it('cobra o telefone do contato preenchido e descarta o bloco em branco', () => {
    const semTelefone = contato({ nome: 'Regina' });
    const curto = contato({ telefone: '1234567' });
    const vazio = contato({ nome: '  ' });
    const form = { ...formVazio(), nome: 'Ana', contatos: [semTelefone, curto, vazio] };
    expect(Object.keys(errosDoForm(form, HOJE).telefones)).toEqual([semTelefone.id, curto.id]);

    const bom = contato({ nome: ' Regina ', relacao: '', telefone: ' (11) 98765-4321 ' });
    expect(camposDoForm({ ...form, contatos: [bom, vazio] }).contatos).toEqual([
      { id: bom.id, nome: 'Regina', telefone: '(11) 98765-4321' },
    ]);
  });

  it('só considera digitado o que tem texto', () => {
    expect(temConteudo({ ...formVazio(), contatos: [contatoVazio()] })).toBe(false);
    expect(temConteudo({ ...formVazio(), observacao: 'x' })).toBe(true);
    expect(temConteudo({ ...formVazio(), contatos: [contato({ relacao: 'mãe' })] })).toBe(true);
  });
});
