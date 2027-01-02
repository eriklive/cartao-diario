import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MENSAGENS_PACIENTE } from '@cartao/shared/models';
import { Relogio } from '../relogio';
import { CofreTerapeuta } from './cofre-terapeuta';
import { PacientesStore, TEXTO_APAGAR_SO_ENCERRADO } from './pacientes';
import { COFRE_TERAPEUTA, SessaoTerapeuta } from './sessao-terapeuta';
import { TerapeutaStore } from './terapeuta-store';

const PIN = '482915';
let sequencia = 0;
let cofre: CofreTerapeuta;

async function montar() {
  cofre = new CofreTerapeuta(1000, `pacientes-${++sequencia}`);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: COFRE_TERAPEUTA, useValue: cofre },
      {
        provide: Relogio,
        useValue: {
          hoje: signal('2026-10-18'),
          agora: () => new Date('2026-10-18T21:00:00.000Z'),
          instante: () => '2026-10-18T21:00:00.000Z',
        },
      },
    ],
  });
  const sessao = TestBed.inject(SessaoTerapeuta);
  await sessao.carregar();
  await sessao.criar(PIN);
  return { sessao, store: TestBed.inject(TerapeutaStore), pacientes: TestBed.inject(PacientesStore) };
}

const nomes = (lista: { nome: string }[]) => lista.map((p) => p.nome);

describe('PacientesStore', () => {
  afterEach(() => cofre.fechar());

  it('criado só com o apelido, aparece nos ativos em ordem A-Z', async () => {
    const { pacientes } = await montar();
    await pacientes.criarPaciente({ nome: 'Marina' });
    const id = await pacientes.criarPaciente({ nome: ' Álvaro ' });
    expect(nomes(pacientes.ativos())).toEqual(['Álvaro', 'Marina']);
    expect(pacientes.paciente(id)()).toMatchObject({ contatos: [], diarioIds: [] });
  });

  it('recusa com os textos da UX', async () => {
    const { pacientes } = await montar();
    await expect(pacientes.criarPaciente({ nome: '  ' })).rejects.toThrow(MENSAGENS_PACIENTE.semNome);
    await expect(pacientes.criarPaciente({ nome: 'Ana', inicioEm: '2026-10-19' })).rejects.toThrow(
      MENSAGENS_PACIENTE.inicioFuturo,
    );
    await expect(
      pacientes.criarPaciente({
        nome: 'Ana',
        contatos: [{ id: '00000000-0000-4000-8000-000000000001', telefone: '1234567' }],
      }),
    ).rejects.toThrow(MENSAGENS_PACIENTE.telefone);
    expect(pacientes.pacientes()).toEqual([]);
  });

  it('encerrar e reativar só mudam o encerramento', async () => {
    const { pacientes } = await montar();
    const id = await pacientes.criarPaciente({ nome: 'Ana', observacao: 'terças' });
    const antes = pacientes.paciente(id)();
    await pacientes.encerrar(id);
    expect(pacientes.paciente(id)()).toEqual({ ...antes, encerradoEm: '2026-10-18' });
    expect(nomes(pacientes.encerrados())).toEqual(['Ana']);
    await pacientes.reativar(id);
    expect(pacientes.paciente(id)()).toEqual(antes);
    await pacientes.atualizarPaciente(id, { observacao: undefined });
    expect(pacientes.paciente(id)()?.observacao).toBeUndefined();
  });

  it('apagar de vez só um encerrado; leva os documentos dele e o tira dos recentes', async () => {
    const { pacientes, store } = await montar();
    const id = await pacientes.criarPaciente({ nome: 'Ana' });
    const outro = await pacientes.criarPaciente({ nome: 'João' });
    const t = '2026-10-18T21:00:00.000Z';
    await store.salvar([{ id: 'nota-1', tipo: 'nota', pacienteId: id, criadoEm: t, atualizadoEm: t }]);
    await pacientes.marcarAberto(outro);
    await pacientes.marcarAberto(id);
    expect(nomes(pacientes.recentes())).toEqual(['Ana', 'João']);

    await expect(pacientes.apagarDeVez(id)).rejects.toThrow(TEXTO_APAGAR_SO_ENCERRADO);
    expect(store.documentos()).toHaveLength(4);

    await pacientes.encerrar(id);
    expect(nomes(pacientes.recentes())).toEqual(['João']);
    await pacientes.apagarDeVez(id);
    expect(
      store
        .documentos()
        .map((d) => d.id)
        .sort(),
    ).toEqual([outro, 'perfil'].sort());
    expect(store.perfil()?.recentes).toEqual([outro]);
  });

  it('abrir uma ficha não conta como mudança nos dados', async () => {
    const { pacientes, store } = await montar();
    const id = await pacientes.criarPaciente({ nome: 'Ana' });
    const antes = store.perfil()?.ultimaMudancaEm;
    await pacientes.marcarAberto(id);
    expect(store.perfil()?.ultimaMudancaEm).toBe(antes);
  });

  it('bloqueado, todas as listas ficam vazias', async () => {
    const { sessao, pacientes } = await montar();
    await pacientes.marcarAberto(await pacientes.criarPaciente({ nome: 'Ana' }));
    sessao.bloquear();
    expect([pacientes.pacientes(), pacientes.ativos(), pacientes.encerrados(), pacientes.recentes()]).toEqual([
      [],
      [],
      [],
      [],
    ]);
  });
});
