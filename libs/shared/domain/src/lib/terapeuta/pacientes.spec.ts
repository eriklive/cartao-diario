import { MENSAGENS_PACIENTE, PacienteSchema, type Paciente } from '@cartao/shared/models';
import {
  atualizarRecentes,
  contarPorAba,
  filtrarPacientes,
  iniciais,
  linkTelefone,
  nomeConfere,
  nomeDuplicado,
  validarInicio,
  validarTelefone,
} from './pacientes';

const T = '2026-10-18T21:00:00.000Z';

function paciente(nome: string, extras: Partial<Paciente> = {}): Paciente {
  return {
    id: crypto.randomUUID(),
    tipo: 'paciente',
    nome,
    contatos: [],
    diarioIds: [],
    criadoEm: T,
    atualizadoEm: T,
    ...extras,
  };
}

const lista = [
  paciente('João'),
  paciente('Ana'),
  paciente('Álvaro'),
  paciente('bia'),
  paciente('Carlos', { encerradoEm: '2026-10-01' }),
  paciente('Apagado', { removidoEm: T }),
];
const nomes = (ps: Paciente[]) => ps.map((p) => p.nome);

describe('pacientes: lista', () => {
  it('busca sem acento e caixa, em ordem alfabética com acentos', () => {
    expect(nomes(filtrarPacientes(lista, 'ativos', 'joao'))).toEqual(['João']);
    expect(nomes(filtrarPacientes(lista, 'ativos'))).toEqual(['Álvaro', 'Ana', 'bia', 'João']);
    expect(filtrarPacientes(lista, 'ativos', 'carlos')).toEqual([]);
  });

  it('separa ativos e encerrados e conta por aba', () => {
    expect(nomes(filtrarPacientes(lista, 'encerrados'))).toEqual(['Carlos']);
    expect(contarPorAba(lista)).toEqual({ ativos: 4, encerrados: 1 });
  });

  it('nome repetido e confirmação por nome ignoram caixa, acento e espaços', () => {
    expect(nomeDuplicado(lista, ' joao ')).toBe(true);
    expect(nomeDuplicado(lista, 'joao', lista[0].id)).toBe(false);
    expect(nomeDuplicado(lista, 'Apagado')).toBe(false);
    expect(nomeConfere('joao', 'João')).toBe(true);
    expect(nomeConfere('  JOÃO ', 'João')).toBe(true);
    expect(nomeConfere('joa', 'João')).toBe(false);
    expect(nomeConfere('', ':)')).toBe(false);
  });

  it('iniciais e recentes (sem repetir, no máximo 3)', () => {
    expect(iniciais('Ana Paula')).toBe('AP');
    expect(iniciais('Marina R.')).toBe('MR');
    expect(iniciais(' joão ')).toBe('JO');
    expect(atualizarRecentes([], 'a')).toEqual(['a']);
    expect(atualizarRecentes(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
    expect(atualizarRecentes(['a', 'b', 'c'], 'd')).toEqual(['d', 'a', 'b']);
  });
});

describe('pacientes: validação', () => {
  it('telefone com 8 a 15 dígitos, +, espaço, parênteses e hífen', () => {
    expect(validarTelefone('(11) 98765-4321')).toBe(true);
    expect(validarTelefone('+55 11 98765-4321')).toBe(true);
    expect(validarTelefone('1234567')).toBe(false);
    expect(validarTelefone('1234567890123456')).toBe(false);
    expect(validarTelefone('11 9876-abcd')).toBe(false);
    expect(linkTelefone('+55 (11) 98765-4321')).toBe('tel:+5511987654321');
  });

  it('início do acompanhamento não pode ser futuro', () => {
    expect(validarInicio('2026-10-18', '2026-10-18')).toBe(true);
    expect(validarInicio('2026-10-19', '2026-10-18')).toBe(false);
  });

  it('o schema recusa nome com 61 caracteres ou só espaços, 4 contatos e telefone ruim', () => {
    const erro = (p: unknown) => PacienteSchema.safeParse(p).error?.issues[0].message;
    expect(PacienteSchema.safeParse(paciente('A'.repeat(60))).success).toBe(true);
    expect(erro(paciente('A'.repeat(61)))).toBe(MENSAGENS_PACIENTE.tamanhoNome);
    expect(erro(paciente('   '))).toBe(MENSAGENS_PACIENTE.semNome);
    const contato = () => ({ id: crypto.randomUUID(), telefone: '11 98765-4321' });
    expect(PacienteSchema.safeParse(paciente('Ana', { contatos: [contato(), contato(), contato()] })).success).toBe(
      true,
    );
    expect(erro(paciente('Ana', { contatos: [contato(), contato(), contato(), contato()] }))).toBe(
      MENSAGENS_PACIENTE.limiteContatos,
    );
    expect(erro(paciente('Ana', { contatos: [{ ...contato(), telefone: '123' }] }))).toBe(MENSAGENS_PACIENTE.telefone);
  });
});
