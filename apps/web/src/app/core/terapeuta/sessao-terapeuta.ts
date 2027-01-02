import { DestroyRef, Injectable, InjectionToken, inject, signal } from '@angular/core';
import {
  PinIncorreto,
  estadoTentativas,
  normalizarTentativas,
  registrarAcerto,
  registrarErro,
  senhaPodeSerPin,
  validarPin,
} from '@cartao/shared/domain';
import {
  ConfigBloqueioSchema,
  ID_PERFIL_TERAPEUTA,
  type ConfigBloqueio,
  type DocumentoBase,
  type PerfilTerapeuta,
  type PreferenciasModo,
  type Tentativas,
} from '@cartao/shared/models';
import { ErroDeValidacao } from '../dados/cartao-store';
import { Armazenamento } from '../plataforma/armazenamento';
import { Relogio } from '../relogio';
import { CofreMudou, CofreTerapeuta, ModoJaExiste, type MensagemDoModo } from './cofre-terapeuta';
import { MENSAGEM_SEM_ESPACO, TerapeutaStore } from './terapeuta-store';

export const COFRE_TERAPEUTA = new InjectionToken<CofreTerapeuta>('cofre-terapeuta', {
  providedIn: 'root',
  factory: () => new CofreTerapeuta(),
});

export type EstadoSessao = 'carregando' | 'inexistente' | 'bloqueado' | 'desbloqueado';

/** `manual` e `diario` bloqueiam também as outras abas; os automáticos valem só para esta. */
export type MotivoBloqueio = 'manual' | 'diario' | 'ausencia' | 'inatividade' | 'outra-aba';

export type ResultadoPin =
  | { ok: true }
  /** `cancelado`: bloqueou (ou saiu) no meio; não conta como nada. */
  | { ok: false; motivo: 'pin' | 'pausa'; tentativas: Tentativas }
  | { ok: false; motivo: 'cancelado' };

export type Suporte = 'ok' | 'sem-protecao' | 'sem-armazenamento';

/**
 * Estado do modo (existe? está aberto?). A chave de dados fica só aqui, num
 * campo privado na memória: nunca em signal, storage ou URL. Bloquear a solta
 * e esvazia o store.
 */
@Injectable({ providedIn: 'root' })
export class SessaoTerapeuta {
  private readonly cofre = inject(COFRE_TERAPEUTA);
  private readonly store = inject(TerapeutaStore);
  private readonly relogio = inject(Relogio);
  private readonly armazenamento = inject(Armazenamento);

  private readonly _estado = signal<EstadoSessao>('carregando');
  readonly estado = this._estado.asReadonly();

  private readonly _bloqueio = signal<ConfigBloqueio>(ConfigBloqueioSchema.parse({}));
  /** Tempos do bloqueio automático; relidos ao desbloquear e ao mudar. */
  readonly bloqueio = this._bloqueio.asReadonly();

  #chave: CryptoKey | null = null;
  /** Cresce a cada bloqueio: o que começou antes dele não abre mais a sessão. */
  private geracao = 0;
  private carga: Promise<void> | null = null;

  constructor() {
    const parar = [
      this.cofre.escutar((mensagem) => void this.aoAvisoDeOutraAba(mensagem)),
      this.cofre.escutarDesatualizado(() => this.bloquear('outra-aba')),
    ];
    inject(DestroyRef).onDestroy(() => parar.forEach((fn) => fn()));
  }

  /** Descobre (uma vez) se o modo existe. As guardas esperam por aqui. */
  carregar(): Promise<void> {
    return (this.carga ??= this.verificarExistencia());
  }

  async suporteDisponivel(): Promise<Suporte> {
    if (!globalThis.crypto?.subtle) return 'sem-protecao';
    if (typeof indexedDB === 'undefined') return 'sem-armazenamento';
    try {
      await this.cofre.existe();
      return 'ok';
    } catch {
      return 'sem-armazenamento';
    }
  }

  /** Onde a pessoa estava por último (RN7). Não é dado de paciente: fica em aberto no banco do modo. */
  async ultimoModo(): Promise<PreferenciasModo['ultimoModo'] | null> {
    try {
      if (!(await this.cofre.existe())) return null;
      return (await this.cofre.lerPreferencias())?.ultimoModo ?? null;
    } catch (erro) {
      console.error('Falha ao ler o último modo', erro);
      return null;
    }
  }

  /** Sem o modo, não cria o banco. Falhar aqui não atrapalha nada além da próxima abertura. */
  async lembrarModo(ultimoModo: PreferenciasModo['ultimoModo']): Promise<void> {
    try {
      if (!(await this.cofre.existe())) return;
      // Sem mudança, não grava: com o armazenamento cheio, nada deve depender disso.
      if ((await this.cofre.lerPreferencias())?.ultimoModo === ultimoModo) return;
      await this.cofre.gravarPreferencias({ ultimoModo });
    } catch (erro) {
      console.error('Falha ao guardar o último modo', erro);
    }
  }

  async criar(pin: string): Promise<void> {
    this.exigirPinValido(pin);
    const agora = this.relogio.instante();
    const perfil: PerfilTerapeuta = {
      id: ID_PERFIL_TERAPEUTA,
      tipo: 'perfil-terapeuta',
      ativadoEm: agora,
      ultimaMudancaEm: agora,
      recentes: [],
      criadoEm: agora,
      atualizadoEm: agora,
    };
    let chave: CryptoKey;
    try {
      chave = await this.cofre.criar(pin, [perfil]);
    } catch (erro) {
      if (erro instanceof ModoJaExiste) {
        await this.verificarExistencia();
        throw erro;
      }
      console.error('Falha ao criar o modo', erro);
      throw new ErroDeValidacao(MENSAGEM_SEM_ESPACO);
    }
    this.carga = Promise.resolve();
    this._bloqueio.set(ConfigBloqueioSchema.parse({}));
    this.abrir(chave, [perfil]);
    await this.lembrarModo('terapeuta');
    // Quem só usa o modo não passa pelo primeiro acesso do diário, que também pede.
    void this.armazenamento.pedirPersistencia();
  }

  /**
   * Restauração sem o modo aberto (aparelho novo ou PIN esquecido): grava o
   * conteúdo do backup sob um PIN novo, substituindo o que houver, numa só
   * transação. Nada muda antes dela.
   */
  async restaurarComPinNovo(pin: string, documentos: DocumentoBase[]): Promise<void> {
    this.exigirPinValido(pin);
    let chave: CryptoKey;
    try {
      if (await this.cofre.existe()) {
        const nova = await this.cofre.novaChave(pin);
        await this.cofre.substituirTudo(nova.chave, nova.meta, documentos);
        chave = nova.chave;
      } else {
        chave = await this.cofre.criar(pin, documentos);
      }
    } catch (erro) {
      console.error('Falha ao restaurar o modo', erro);
      throw new ErroDeValidacao(MENSAGEM_SEM_ESPACO);
    }
    await this.zerarTentativas();
    this._bloqueio.set(await this.cofre.lerBloqueio());
    this.carga = Promise.resolve();
    this.abrir(chave, documentos);
    await this.lembrarModo('terapeuta');
    void this.armazenamento.pedirPersistencia();
  }

  /** Contador de erros, já corrigido se o relógio do aparelho voltou. */
  async tentativas(): Promise<Tentativas> {
    const agora = this.relogio.agora();
    return this.cofre.atualizarTentativas((t) => normalizarTentativas(t, agora));
  }

  async desbloquear(pin: string): Promise<ResultadoPin> {
    const geracao = this.geracao;
    const antes = await this.tentativas();
    if (estadoTentativas(antes, this.relogio.agora()).emPausa) return { ok: false, motivo: 'pausa', tentativas: antes };
    let chave: CryptoKey;
    try {
      chave = await this.cofre.abrir(pin);
    } catch (erro) {
      if (!(erro instanceof PinIncorreto)) throw erro;
      // Saiu no meio: a tentativa é descartada. Não revela nada, porque o PIN certo também não abre.
      return geracao === this.geracao ? this.contarErro() : { ok: false, motivo: 'cancelado' };
    }
    const documentos = await this.cofre.lerTudo(chave);
    const bloqueio = await this.cofre.lerBloqueio();
    if (geracao !== this.geracao) return { ok: false, motivo: 'cancelado' };
    await this.zerarTentativas();
    if (geracao !== this.geracao) return { ok: false, motivo: 'cancelado' };
    this._bloqueio.set(bloqueio);
    this.abrir(chave, documentos);
    await this.lembrarModo('terapeuta');
    return { ok: true };
  }

  /**
   * Confere o PIN atual sem mudar nada (antes de trocar o PIN ou desativar o
   * modo). O erro e a pausa são os mesmos da tela do PIN.
   */
  async conferirPin(pin: string): Promise<ResultadoPin> {
    const geracao = this.geracao;
    const antes = await this.tentativas();
    if (estadoTentativas(antes, this.relogio.agora()).emPausa) return { ok: false, motivo: 'pausa', tentativas: antes };
    try {
      await this.cofre.abrir(pin);
    } catch (erro) {
      if (!(erro instanceof PinIncorreto)) throw erro;
      return geracao === this.geracao ? this.contarErro() : { ok: false, motivo: 'cancelado' };
    }
    if (geracao !== this.geracao) return { ok: false, motivo: 'cancelado' };
    await this.zerarTentativas();
    return { ok: true };
  }

  /**
   * A senha escolhida para o backup é o PIN? Só com o modo aberto, e sem contar
   * tentativa: quem está aqui já digitou o PIN.
   */
  async senhaAbreCofre(senha: string): Promise<boolean> {
    if (this._estado() !== 'desbloqueado' || !senhaPodeSerPin(senha)) return false;
    try {
      await this.cofre.abrir(senha);
      return true;
    } catch (erro) {
      if (erro instanceof PinIncorreto) return false;
      throw erro;
    }
  }

  /** O PIN atual errado conta no mesmo contador da tela do PIN. */
  async trocarPin(atual: string, novo: string): Promise<ResultadoPin> {
    this.exigirPinValido(novo);
    const antes = await this.tentativas();
    if (estadoTentativas(antes, this.relogio.agora()).emPausa) return { ok: false, motivo: 'pausa', tentativas: antes };
    try {
      await this.cofre.reembrulhar(atual, novo);
    } catch (erro) {
      if (erro instanceof PinIncorreto) return this.contarErro();
      console.error('Falha ao trocar o PIN', erro);
      throw new ErroDeValidacao('Não deu para trocar o PIN. O PIN antigo continua valendo.');
    }
    await this.zerarTentativas();
    return { ok: true };
  }

  /** Vale na hora, nesta aba e nas outras abertas. */
  async definirBloqueio(config: ConfigBloqueio): Promise<void> {
    await this.cofre.gravarBloqueio(config);
    this._bloqueio.set(config);
    this.cofre.avisar('mudou');
  }

  bloquear(motivo: MotivoBloqueio = 'manual'): void {
    this.geracao++;
    this.#chave = null;
    this.store.limpar();
    if (this._estado() === 'desbloqueado') this._estado.set('bloqueado');
    if (motivo === 'manual' || motivo === 'diario') this.cofre.avisar('bloquear');
  }

  /** Apaga o banco do modo. O diário pessoal não muda. */
  async apagarModo(): Promise<void> {
    // Sem passar por "bloqueado": quem apaga com o modo aberto não pode ser levado à tela do PIN no meio.
    this.geracao++;
    this.#chave = null;
    this.store.limpar();
    try {
      await this.cofre.apagarTudo();
    } catch (erro) {
      this.bloquear('outra-aba');
      throw erro;
    }
    this._estado.set('inexistente');
    this.cofre.avisar('bloquear');
  }

  /* Interno */

  private exigirPinValido(pin: string): void {
    if (validarPin(pin)) throw new ErroDeValidacao('Escolha um PIN de 6 a 12 números, difícil de adivinhar.');
  }

  /** Com o PIN certo, não conseguir gravar o contador (disco cheio) não pode trancar os dados. */
  private async zerarTentativas(): Promise<void> {
    try {
      await this.cofre.atualizarTentativas(registrarAcerto);
    } catch (erro) {
      console.error('Falha ao zerar as tentativas', erro);
    }
  }

  private async contarErro(): Promise<ResultadoPin> {
    const agora = this.relogio.agora();
    const tentativas = await this.cofre.atualizarTentativas((t) => registrarErro(t, agora));
    return { ok: false, motivo: 'pin', tentativas };
  }

  private abrir(chave: CryptoKey, documentos: Awaited<ReturnType<CofreTerapeuta['lerTudo']>>): void {
    this.#chave = chave;
    this.store.abrir(documentos, async (salvar, remover) => {
      try {
        await this.cofre.salvar(chave, salvar, remover);
      } catch (erro) {
        // O modo foi apagado ou restaurado em outra aba: esta chave não vale mais.
        if (erro instanceof CofreMudou) this.bloquear('outra-aba');
        throw erro;
      }
    });
    this._estado.set('desbloqueado');
  }

  private async verificarExistencia(): Promise<void> {
    let existe = false;
    try {
      existe = await this.cofre.existe();
    } catch (erro) {
      console.error('Falha ao abrir o modo terapeuta', erro);
      // Falha passageira não fica guardada: a próxima rota tenta de novo.
      this.carga = null;
    }
    if (!existe) {
      this.#chave = null;
      this.store.limpar();
      this._estado.set('inexistente');
    } else if (this._estado() !== 'desbloqueado') {
      this._estado.set('bloqueado');
    }
  }

  private async aoAvisoDeOutraAba(mensagem: MensagemDoModo): Promise<void> {
    if (this._estado() === 'carregando') return;
    if (mensagem === 'bloquear') {
      this.bloquear('outra-aba');
      await this.verificarExistencia();
      return;
    }
    const chave = this.#chave;
    if (!chave) {
      await this.verificarExistencia();
      return;
    }
    try {
      this._bloqueio.set(await this.cofre.lerBloqueio());
      await this.store.recarregar(() => this.cofre.lerTudo(chave));
    } catch {
      this.bloquear('outra-aba');
      await this.verificarExistencia();
    }
  }
}
