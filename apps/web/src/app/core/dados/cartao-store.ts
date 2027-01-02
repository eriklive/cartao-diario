import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import {
  ANOTACAO_MAX,
  IMPULSOS_FIXOS,
  INTENSIDADE_MAX,
  JANELA_EDICAO_DIAS,
  type Backup,
  HabilidadeIdSchema,
  USO_HABILIDADE_MAX,
  canonizarHabilidade,
  type Comportamento,
  type DataLocal,
  type Dados,
  type Dia,
  type Fechamento,
  type Lembrete,
  type Perfil,
  type Registro,
  type RespostaRegistro,
} from '@cartao/shared/models';
import {
  alvosArquivados,
  alvosAtivos,
  consolidarDia,
  criarBackup,
  diaConsolidado,
  ehDiaNoModeloNovo,
  impulsos,
  estaOculto,
  podeOcultar,
  indexar,
  naOrdemDoCatalogo,
  menorData,
  normalizarResposta,
  RESPOSTA_MARCADA,
  paraDataLocal,
  podeAdicionarAlvo,
  proximaOrdem,
  somarDias,
  validarNomeComportamento,
  vigentes,
} from '@cartao/shared/domain';
import { EspelhoAnotacao } from '../plataforma/espelho-anotacao';
import { Relogio } from '../relogio';
import { CartaoRepository, type Inscricao, type Mudancas } from './cartao-repository';
import { novoId } from './ids';

/** Erro de regra de negócio, com mensagem pronta para a pessoa. */
export class ErroDeValidacao extends Error {
  override readonly name = 'ErroDeValidacao';
}

export type CamposFechamento = Pick<
  Fechamento,
  'tarefaCasa' | 'resultadoTarefa' | 'progresso' | 'entradasSessao' | 'notasTerapeuta'
>;

/** Campos do `Dia` que as ações gravam. */
export type AlteracoesDoDia = Partial<Pick<Dia, 'usoHabilidade' | 'habilidades' | 'anotacao' | 'concluidoEm'>>;

const chave = (data: DataLocal, comportamentoId: string) => `${data}|${comportamentoId}`;

function substituirPor<T>(lista: T[], novos: T[] | undefined, id: (x: T) => string): T[] {
  if (!novos?.length) return lista;
  const porId = new Map(lista.map((x) => [id(x), x]));
  for (const n of novos) porId.set(id(n), n);
  return [...porId.values()];
}

const VAZIO: Dados = { perfil: null, comportamentos: [], registros: [], dias: [], fechamentos: [] };

function mesclar(d: Dados, m: Mudancas): Dados {
  return {
    perfil: m.perfil ?? d.perfil,
    comportamentos: substituirPor(d.comportamentos, m.comportamentos, (c) => c.id),
    registros: substituirPor(d.registros, m.registros, (r) => chave(r.data, r.comportamentoId)),
    dias: substituirPor(d.dias, m.dias, (x) => x.data),
    fechamentos: substituirPor(d.fechamentos, m.fechamentos, (f) => f.semanaInicio),
  };
}

/**
 * Estado do app em signals, alimentado pelo repositório, e as ações que o
 * alteram. As telas leem daqui e chamam as ações; ninguém fala com o banco.
 */
@Injectable({ providedIn: 'root' })
export class CartaoStore {
  private readonly repo = inject(CartaoRepository);
  private readonly relogio = inject(Relogio);
  private readonly espelho = inject(EspelhoAnotacao);

  private readonly _dados = signal<Dados | null>(null);
  private readonly _erro = signal<unknown>(null);
  private readonly primeiraCarga: Promise<void>;

  readonly dados = this._dados.asReadonly();
  readonly erro = this._erro.asReadonly();
  readonly carregado = computed(() => this._dados() !== null);
  readonly hoje = this.relogio.hoje;

  readonly perfil = computed(() => this._dados()?.perfil ?? null);
  readonly configurado = computed(() => !!this.perfil()?.onboardingConcluidoEm);
  /** Aviso único "Os nomes das habilidades mudaram" (gravado pela migração para quem já tinha registros). */
  readonly avisoNomesPendente = computed(() => this.perfil()?.avisoNomesHabilidades === 'pendente');
  /** Só dígitos e "+", pronto para `tel:`. */
  readonly telefoneTerapeuta = computed(() => this.perfil()?.contatoTerapeuta?.replace(/[^\d+]/g, '') || undefined);
  readonly comportamentos = computed(() => vigentes(this._dados()?.comportamentos ?? []));
  readonly impulsos = computed(() => impulsos(this.comportamentos()));
  /** "Usar drogas" oculto do registro do dia (para Ajustes e Exportar), ou `undefined`. */
  readonly impulsoOculto = computed(() => this.impulsos().find(estaOculto));
  readonly alvosAtivos = computed(() => alvosAtivos(this.comportamentos()));
  readonly alvosArquivados = computed(() => alvosArquivados(this.comportamentos()));
  readonly podeAdicionarAlvo = computed(() => podeAdicionarAlvo(this.comportamentos()));
  readonly indice = computed(() => indexar(this._dados()?.dias ?? [], this._dados()?.registros ?? []));
  readonly fechamentos = computed(
    () => new Map((this._dados()?.fechamentos ?? []).filter((f) => !f.removidoEm).map((f) => [f.semanaInicio, f])),
  );
  /**
   * Início do uso: o dia do primeiro acesso ou o dia mais antigo já preenchido
   * (quem preenche dias anteriores puxa o início para trás). Antes dele, nada
   * conta como falta.
   */
  readonly primeiroDia = computed(() => {
    const indice = this.indice();
    const concluido = this.perfil()?.onboardingConcluidoEm;
    let inicio = concluido ? menorData(paraDataLocal(new Date(concluido)), this.hoje()) : this.hoje();
    for (const d of indice.registrosPorData.keys()) inicio = menorData(inicio, d);
    for (const d of indice.diasConcluidos) inicio = menorData(inicio, d);
    return inicio;
  });
  readonly temRegistros = computed(
    () => this.indice().registrosPorData.size > 0 || this.indice().diasConcluidos.size > 0,
  );

  private readonly registrosBrutos = computed(
    () => new Map((this._dados()?.registros ?? []).map((r) => [chave(r.data, r.comportamentoId), r])),
  );

  /** Assinatura viva do repositório (a da carga inicial ou a do último `recarregar()`). */
  private inscricao: Inscricao | null = null;
  /** Até a primeira leitura dar certo, a próxima que der certo recupera os espelhos da anotação. */
  private espelhosRecuperados = false;

  constructor() {
    this.primeiraCarga = this.assinar();
    inject(DestroyRef).onDestroy(() => this.inscricao?.unsubscribe());
  }

  /**
   * Tenta ler os dados de novo depois de uma falha (ex.: "Tentar de novo" no
   * Histórico): limpa o erro e volta a assinar o repositório, pelo mesmo
   * caminho da carga inicial. Resolve com a primeira resposta (dados ou erro).
   */
  recarregar(): Promise<void> {
    this._erro.set(null);
    this.inscricao?.unsubscribe();
    return this.assinar();
  }

  private assinar(): Promise<void> {
    let resolver!: () => void;
    const carga = new Promise<void>((r) => (resolver = r));
    let primeira = true;
    this.inscricao = this.repo.observar().subscribe({
      next: (dados) => {
        this._dados.set(dados);
        // Uma releitura que dá certo (outra aba gravou) encerra a falha anterior.
        this._erro.set(null);
        if (!primeira) return;
        primeira = false;
        if (this.espelhosRecuperados) {
          resolver();
          return;
        }
        this.espelhosRecuperados = true;
        // A carga só termina depois de gravar as anotações que ficaram no espelho.
        void this.recuperarEspelhos().finally(resolver);
      },
      error: (erro) => {
        console.error('Falha ao abrir os dados', erro);
        this._erro.set(erro);
        resolver();
      },
    });
    return carga;
  }

  aguardarCarga(): Promise<void> {
    return this.primeiraCarga;
  }

  /* Leitura */

  comportamento(id: string): Comportamento | undefined {
    return this.comportamentos().find((c) => c.id === id);
  }

  registro(data: DataLocal, comportamentoId: string): Registro | undefined {
    const r = this.registrosBrutos().get(chave(data, comportamentoId));
    return r && !r.removidoEm ? r : undefined;
  }

  fechamento(semanaInicio: DataLocal): Fechamento | undefined {
    return this.fechamentos().get(semanaInicio);
  }

  /** H e habilidades do dia, do `Dia` ou derivados dos registros antigos. Reativo (lê o índice). */
  diaConsolidado(data: DataLocal) {
    return diaConsolidado(this.indice(), data);
  }

  /* Ações */

  async concluirOnboarding(entrada: { nome: string; alvos: string[]; lembrete: Lembrete }): Promise<void> {
    const agora = this.relogio.instante();
    // Os itens do primeiro acesso valem também para os dias que ainda dá para preencher.
    const ativoDesde = somarDias(this.hoje(), -JANELA_EDICAO_DIAS);
    const existentes = this.comportamentos();
    const novos: Comportamento[] = [];
    IMPULSOS_FIXOS.forEach((imp, ordem) => {
      if (existentes.some((c) => c.chave === imp.chave)) return;
      novos.push({
        id: novoId(),
        tipo: 'impulso',
        chave: imp.chave,
        nome: imp.nome,
        ordem,
        ativoDesde,
        criadoEm: agora,
        atualizadoEm: agora,
      });
    });
    let ordem = proximaOrdem(existentes, 'alvo');
    for (const nome of entrada.alvos) {
      const erro = validarNomeComportamento(nome, [...existentes, ...novos]);
      if (erro) continue;
      novos.push({
        id: novoId(),
        tipo: 'alvo',
        nome: nome.trim(),
        ordem: ordem++,
        ativoDesde,
        criadoEm: agora,
        atualizadoEm: agora,
      });
    }
    const perfil: Perfil = {
      ...this.perfil(),
      nome: entrada.nome.trim(),
      lembrete: entrada.lembrete,
      onboardingConcluidoEm: agora,
      diarioId: this.perfil()?.diarioId ?? novoId(),
      atualizadoEm: agora,
    };
    await this.salvar({ perfil, comportamentos: novos });
  }

  async salvarResposta(data: DataLocal, comportamentoId: string, resposta: RespostaRegistro): Promise<void> {
    await this.gravarRegistro(this.montarRegistro(data, comportamentoId, resposta));
  }

  /**
   * Marca o comportamento no dia, ainda sem nota nem "agiu?" (linha incompleta,
   * sai em branco na exportação). Se já houver registro vigente, nada muda.
   */
  async marcarComportamento(data: DataLocal, comportamentoId: string): Promise<void> {
    if (this.registro(data, comportamentoId)) return;
    await this.gravarRegistro(this.montarRegistro(data, comportamentoId, { ...RESPOSTA_MARCADA }));
  }

  /**
   * Nota do impulso (0 a 5) de um comportamento no dia; `null` tira a nota.
   * Impulso 0 força "agiu: Não"; sem nota, "agiu?" volta a ficar sem resposta.
   */
  async responderImpulso(data: DataLocal, comportamentoId: string, valor: number | null): Promise<void> {
    if (valor !== null && !(Number.isInteger(valor) && valor >= 0 && valor <= INTENSIDADE_MAX)) {
      throw new ErroDeValidacao(`O impulso vai de 0 a ${INTENSIDADE_MAX}.`);
    }
    const seguiu = this.registro(data, comportamentoId)?.seguiu ?? null;
    await this.gravarRegistro(this.montarRegistro(data, comportamentoId, { intensidade: valor, seguiu }));
  }

  /**
   * "Agiu?" de um comportamento no dia; `null` = sem resposta. Com impulso 0 ou
   * sem nota, as regras prevalecem. Sem registro vigente (linha desmarcada),
   * nada muda: responder "agiu?" não marca o comportamento sozinho.
   */
  async responderAcao(data: DataLocal, comportamentoId: string, valor: boolean | null): Promise<void> {
    const existente = this.registro(data, comportamentoId);
    if (!existente) return;
    const { intensidade } = existente;
    await this.gravarRegistro(this.montarRegistro(data, comportamentoId, { intensidade, seguiu: valor }));
  }

  /**
   * Desmarcar ou limpar: o item volta a contar como 0 naquele dia. Num dia
   * ainda no formato antigo, o `Dia` é materializado na mesma transação com H e
   * habilidades derivados **antes** da lápide: a união das habilidades e o
   * maior H do dia não mudam ao desmarcar. O registro com lápide mantém os
   * campos legados.
   */
  async limparResposta(data: DataLocal, comportamentoId: string): Promise<void> {
    const existente = this.registrosBrutos().get(chave(data, comportamentoId));
    if (!existente || existente.removidoEm) return;
    const agora = this.relogio.instante();
    const lapide: Mudancas = { registros: [{ ...existente, removidoEm: agora, atualizadoEm: agora }] };
    const { usoHabilidade, habilidades, formatoAntigo } = this.diaConsolidado(data);
    if (!formatoAntigo) {
      await this.salvar(lapide);
      return;
    }
    await this.gravarDia(data, { usoHabilidade, habilidades: [...habilidades] }, lapide);
  }

  /**
   * Anotação do dia, gravada como digitada (sem `trim`; `''` quando apagada).
   * Antes de ir ao IndexedDB, o texto vai para o espelho síncrono em
   * `localStorage`, apagado depois do commit (RN10). Um dia antigo é
   * materializado com H e habilidades derivados (`gravarDia`).
   */
  async salvarAnotacao(data: DataLocal, texto: string, opcoes: { espelhar?: boolean } = {}): Promise<void> {
    if (texto.length > ANOTACAO_MAX) {
      throw new ErroDeValidacao(`A anotação vai até ${ANOTACAO_MAX.toLocaleString('pt-BR')} caracteres.`);
    }
    if (opcoes.espelhar ?? true) this.espelho.escrever(data, texto);
    await this.gravarDia(data, { anotacao: texto });
    this.espelho.apagar(data, texto);
  }

  /**
   * Escreve na hora o espelho de emergência da anotação, sem gravar no banco.
   * `GravacaoDoDia` chama a cada tecla e ao pôr o texto na fila, para o texto
   * mais novo estar no espelho mesmo com uma gravação anterior em andamento;
   * depois grava com `salvarAnotacao(..., { espelhar: false })`, para um texto
   * antigo da fila não sobrescrever o espelho do mais novo.
   */
  espelharAnotacao(data: DataLocal, texto: string): void {
    if (texto.length <= ANOTACAO_MAX) this.espelho.escrever(data, texto);
  }

  /** Cria um comportamento-alvo que aparece a partir de `ativoDesde`, opcionalmente já com a resposta do dia. */
  async criarAlvo(nome: string, ativoDesde: DataLocal, resposta?: RespostaRegistro): Promise<Comportamento> {
    if (!this.podeAdicionarAlvo()) {
      throw new ErroDeValidacao('Você chegou ao limite de 7 comportamentos-alvo. Arquive um para abrir espaço.');
    }
    const erro = validarNomeComportamento(nome, this.comportamentos());
    if (erro) throw new ErroDeValidacao(erro);
    const agora = this.relogio.instante();
    const alvo: Comportamento = {
      id: novoId(),
      tipo: 'alvo',
      nome: nome.trim(),
      ordem: proximaOrdem(this.comportamentos(), 'alvo'),
      ativoDesde,
      criadoEm: agora,
      atualizadoEm: agora,
    };
    if (resposta) {
      await this.gravarRegistro(this.montarRegistro(ativoDesde, alvo.id, resposta), { comportamentos: [alvo] });
    } else await this.salvar({ comportamentos: [alvo] });
    return alvo;
  }

  async renomearComportamento(id: string, nome: string): Promise<void> {
    const atual = this.exigirComportamento(id);
    const erro = validarNomeComportamento(nome, this.comportamentos(), id);
    if (erro) throw new ErroDeValidacao(erro);
    await this.salvar({ comportamentos: [{ ...atual, nome: nome.trim(), atualizadoEm: this.relogio.instante() }] });
  }

  async arquivarAlvo(id: string): Promise<void> {
    const atual = this.exigirComportamento(id);
    if (atual.tipo !== 'alvo') throw new ErroDeValidacao('Os impulsos do cartão não podem ser arquivados.');
    await this.salvar({
      comportamentos: [{ ...atual, arquivadoEm: this.hoje(), atualizadoEm: this.relogio.instante() }],
    });
  }

  async restaurarAlvo(id: string): Promise<void> {
    const atual = this.exigirComportamento(id);
    if (!this.podeAdicionarAlvo()) {
      throw new ErroDeValidacao('Você já tem 7 comportamentos-alvo ativos. Arquive um antes de restaurar.');
    }
    const { arquivadoEm: _, ...restaurado } = atual;
    await this.salvar({ comportamentos: [{ ...restaurado, atualizadoEm: this.relogio.instante() }] });
  }

  /**
   * Oculta "Usar drogas" do registro do dia. Os registros ficam guardados e
   * continuam na exportação da semana em que existem (RN15–RN18). Qualquer
   * outro comportamento é recusado: Me matar e Me ferir nunca saem do cartão.
   */
  async ocultarImpulso(id: string): Promise<void> {
    const atual = this.exigirOcultavel(id);
    if (atual.ocultoEm) return;
    const agora = this.relogio.instante();
    await this.salvar({ comportamentos: [{ ...atual, ocultoEm: agora, atualizadoEm: agora }] });
  }

  /** Mostra de novo "Usar drogas" no registro do dia. */
  async mostrarImpulso(id: string): Promise<void> {
    const atual = this.exigirOcultavel(id);
    if (!atual.ocultoEm) return;
    const { ocultoEm: _, ...visivel } = atual;
    await this.salvar({ comportamentos: [{ ...visivel, atualizadoEm: this.relogio.instante() }] });
  }

  private exigirOcultavel(id: string): Comportamento {
    const atual = this.exigirComportamento(id);
    if (!podeOcultar(atual)) throw new ErroDeValidacao('Só “Usar drogas” pode ser ocultado do registro.');
    return atual;
  }

  /** "Concluir": o dia passa a contar como preenchido, mesmo sem nada marcado. */
  async concluirDia(data: DataLocal): Promise<void> {
    const existente = this.diaBruto(data);
    const concluidoEm = existente && !existente.removidoEm ? existente.concluidoEm : undefined;
    await this.gravarDia(data, { concluidoEm: concluidoEm ?? this.relogio.instante() });
  }

  /** Marca ou desmarca uma habilidade do dia. Ids legados viram o canônico. */
  async marcarHabilidadeDoDia(data: DataLocal, id: string, marcada: boolean): Promise<void> {
    if (!HabilidadeIdSchema.safeParse(id).success) throw new ErroDeValidacao('Habilidade inválida.');
    const canonico = canonizarHabilidade(id);
    const atuais = this.diaConsolidado(data).habilidades;
    const jaMarcada = atuais.includes(canonico);
    if (marcada === jaMarcada && this.diaNoModeloNovo(data)) return;
    const habilidades = marcada
      ? naOrdemDoCatalogo(jaMarcada ? atuais : [...atuais, canonico])
      : atuais.filter((h) => h !== canonico);
    await this.gravarDia(data, { habilidades });
  }

  /** H do dia, 0 a 7. `null` = sem resposta (diferente de 0). */
  async responderUsoDoDia(data: DataLocal, valor: number | null): Promise<void> {
    if (valor !== null && !(Number.isInteger(valor) && valor >= 0 && valor <= USO_HABILIDADE_MAX)) {
      throw new ErroDeValidacao(`O uso de habilidades vai de 0 a ${USO_HABILIDADE_MAX}.`);
    }
    await this.gravarDia(data, { usoHabilidade: valor });
  }

  async salvarFechamento(semanaInicio: DataLocal, campos: CamposFechamento, fechar: boolean): Promise<void> {
    const agora = this.relogio.instante();
    const existente = this._dados()?.fechamentos.find((f) => f.semanaInicio === semanaInicio);
    const fechadaEm = fechar ? agora : existente && !existente.removidoEm ? existente.fechadaEm : undefined;
    const fechamento: Fechamento = {
      semanaInicio,
      ...campos,
      criadoEm: existente?.criadoEm ?? agora,
      atualizadoEm: agora,
      ...(fechadaEm ? { fechadaEm } : {}),
    };
    await this.salvar({ fechamentos: [fechamento] });
  }

  async atualizarPerfil(alteracoes: Partial<Omit<Perfil, 'atualizadoEm'>>): Promise<void> {
    const atual = this.perfil();
    if (!atual) throw new ErroDeValidacao('Conclua o primeiro acesso antes.');
    await this.salvar({ perfil: { ...atual, ...alteracoes, atualizadoEm: this.relogio.instante() } });
  }

  /**
   * Dispensa o aviso de nomes. Falha em silêncio: o aviso some agora e, se a
   * gravação falhou, volta na próxima abertura do app.
   */
  async dispensarAvisoNomes(): Promise<void> {
    const atual = this.perfil();
    if (!atual || atual.avisoNomesHabilidades !== 'pendente') return;
    const perfil: Perfil = { ...atual, avisoNomesHabilidades: 'dispensado', atualizadoEm: this.relogio.instante() };
    try {
      await this.salvar({ perfil });
    } catch {
      this._dados.update((d) => (d ? { ...d, perfil } : d));
    }
  }

  /**
   * Monta o backup na hora, a partir do que já está em memória: assim o
   * "compartilhar" pode ser chamado ainda dentro do toque da pessoa.
   * O perfil dentro do backup já sai com a data deste backup.
   */
  montarBackup(): Backup {
    const dados = this._dados();
    if (!dados) throw new ErroDeValidacao('Os dados ainda estão carregando.');
    const agora = this.relogio.agora();
    const perfil = dados.perfil ? { ...dados.perfil, ultimoBackupEm: agora.toISOString() } : null;
    return criarBackup({ ...dados, perfil }, agora);
  }

  async registrarBackup(backup: Backup): Promise<void> {
    if (backup.dados.perfil) await this.salvar({ perfil: backup.dados.perfil });
  }

  async restaurarBackup(backup: Backup): Promise<void> {
    // O id do diário é o do backup; backup antigo, sem id, mantém o do aparelho (ou ganha um).
    const { perfil } = backup.dados;
    const dados: Dados = {
      ...backup.dados,
      perfil: perfil && { ...perfil, diarioId: perfil.diarioId ?? this.perfil()?.diarioId ?? novoId() },
    };
    await this.repo.substituirTudo(dados);
    // Um espelho pendente é de antes do backup: não pode voltar por cima dele.
    this.espelho.limparTodos();
    this._dados.set(dados);
  }

  /**
   * Espelho que sobrou = gravação que não terminou (app fechado no meio). É
   * sempre o texto mais novo daquela data: grava e apaga. Se falhar de novo,
   * o espelho fica para a próxima carga.
   */
  private async recuperarEspelhos(): Promise<void> {
    for (const { data, texto } of this.espelho.pendentes()) {
      try {
        await this.salvarAnotacao(data, texto);
      } catch (erro) {
        console.error('Falha ao recuperar a anotação de', data, erro);
      }
    }
  }

  /** Grava e, depois do commit, aplica a mesma mudança no estado em memória. */
  private async salvar(mudancas: Mudancas): Promise<void> {
    await this.repo.salvar(mudancas);
    this._dados.update((d) => (d ? mesclar(d, mudancas) : d));
  }

  /**
   * Resposta de um comportamento. Monta o registro campo a campo: H e habilidades
   * legados do registro existente são preservados (nunca vêm da resposta).
   */
  private montarRegistro(data: DataLocal, comportamentoId: string, resposta: RespostaRegistro): Registro {
    const agora = this.relogio.instante();
    const existente = this.registrosBrutos().get(chave(data, comportamentoId));
    const { intensidade, seguiu } = normalizarResposta(resposta);
    const usoHabilidade = existente?.usoHabilidade;
    const habilidades = existente?.habilidades;
    return {
      data,
      comportamentoId,
      intensidade,
      seguiu,
      ...(usoHabilidade !== undefined ? { usoHabilidade } : {}),
      ...(habilidades !== undefined ? { habilidades: [...habilidades] } : {}),
      criadoEm: existente?.criadoEm ?? agora,
      atualizadoEm: agora,
    };
  }

  /**
   * Grava o registro. Se o dia ainda está no formato antigo, materializa o
   * `Dia` na mesma transação, para que o que a pessoa vê não mude com a
   * gravação.
   */
  private async gravarRegistro(registro: Registro, extras: Mudancas = {}): Promise<void> {
    const mudancas: Mudancas = { ...extras, registros: [...(extras.registros ?? []), registro] };
    if (this.diaNoModeloNovo(registro.data)) await this.salvar(mudancas);
    else await this.gravarDia(registro.data, {}, mudancas);
  }

  /**
   * Grava o `Dia` com `alteracoes`, numa só transação com `extras`. Um dia
   * ainda no formato antigo parte dos valores derivados (`consolidarDia`) dos
   * registros já com `extras` aplicado: passa ao modelo novo sem mudar de valor.
   */
  private async gravarDia(data: DataLocal, alteracoes: AlteracoesDoDia, extras: Mudancas = {}): Promise<void> {
    const agora = this.relogio.instante();
    const bruto = this.diaBruto(data);
    const existente = bruto && !bruto.removidoEm ? bruto : undefined;
    let base: Dia;
    if (ehDiaNoModeloNovo(existente)) {
      base = existente;
    } else {
      const registros = mesclar(this._dados() ?? VAZIO, { registros: extras.registros }).registros.filter(
        (r) => r.data === data && !r.removidoEm,
      );
      const derivado = consolidarDia(existente, registros);
      base = {
        ...(existente ?? {}),
        data,
        usoHabilidade: derivado.usoHabilidade,
        habilidades: derivado.habilidades,
        criadoEm: existente?.criadoEm ?? bruto?.criadoEm ?? agora,
        atualizadoEm: agora,
      };
    }
    const { removidoEm: _, ...vivo } = { ...base, ...alteracoes } as Dia;
    const dia: Dia = { ...vivo, data, atualizadoEm: agora };
    await this.salvar({ ...extras, dias: [...(extras.dias ?? []), dia] });
  }

  private diaBruto(data: DataLocal): Dia | undefined {
    return this._dados()?.dias.find((d) => d.data === data);
  }

  private diaNoModeloNovo(data: DataLocal): boolean {
    return ehDiaNoModeloNovo(this.indice().diasPorData.get(data));
  }

  private exigirComportamento(id: string): Comportamento {
    const c = this.comportamento(id);
    if (!c) throw new ErroDeValidacao('Comportamento não encontrado.');
    return c;
  }
}
