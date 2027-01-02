import { DOCUMENT, Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { nomeDuplicado } from '@cartao/shared/domain';
import { MENSAGENS_PACIENTE } from '@cartao/shared/models';
import type { SaidaConfirmavel } from '../../../core/guardas';
import { Relogio } from '../../../core/relogio';
import { PacientesStore, TEXTO_FICHA_INEXISTENTE } from '../../../core/terapeuta/pacientes';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { Avisos } from '../../../ui/avisos';
import { Cabecalho } from '../../../ui/cabecalho';
import { Dialogo } from '../../../ui/dialogo';
import { CamposPacienteForm } from './campos-paciente';
import {
  camposParaAtualizar,
  contatosComErro,
  erroDoInicio,
  erroDoNome,
  formDoPaciente,
  formVazio,
  mudaAFicha,
  temErros,
  type ContatoForm,
  type ErrosDoForm,
  type FormPaciente,
} from './formulario';
import { ROTULO_TENTAR_DE_NOVO, TEXTO_FALHA_FICHA } from './textos';

/** Espera a pessoa parar de digitar antes de gravar. */
export const ATRASO_SALVAR_MS = 500;

type Estado = '' | 'salvando' | 'salvo' | 'nao-salvo';
const TEXTO_DO_ESTADO: Record<Estado, string> = {
  '': '',
  salvando: 'Salvando…',
  salvo: 'Salvo',
  'nao-salvo': 'Não salvo',
};

type Pergunta = { tipo: 'telefone'; contato: string } | { tipo: 'falha' };

/** Edição da ficha (RN22): grava sozinha, com os mesmos campos do cadastro. */
@Component({
  selector: 'cd-editar-paciente',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Cabecalho, CamposPacienteForm, Dialogo, RouterLink],
  styles: `
    .estado {
      flex: 1;
      color: var(--cd-texto-suave);
    }
    .cd-rodape .cd-botao {
      min-width: 140px;
    }
  `,
  template: `
    <main class="cd-tela">
      <cd-cabecalho titulo="Editar ficha" selo="Modo terapeuta" [voltarPara]="rotaFicha()" [voltarNoHistorico]="true" />
      @if (paciente()) {
        <div class="cd-conteudo cd-conteudo--com-rodape">
          <cd-campos-paciente
            [valor]="form()"
            [erros]="erros()"
            [repetido]="repetido()"
            [hoje]="hoje"
            (valorChange)="mudar($event)"
            (saiuDoTelefone)="conferirTelefone($event)"
          />
        </div>
        <div class="cd-rodape">
          <div class="cd-rodape__interno">
            <p class="estado" role="status">{{ textoEstado() }}</p>
            <button type="button" class="cd-botao cd-botao--primario" (click)="pronto()">Pronto</button>
          </div>
        </div>
      } @else if (aberto()) {
        <div class="cd-conteudo">
          <p>{{ textoInexistente }}</p>
          <a class="cd-botao" routerLink="/terapeuta/pacientes">Ver pacientes</a>
        </div>
      }

      <cd-dialogo
        [aberto]="!!pergunta()"
        [titulo]="tituloDaPergunta()"
        [mensagem]="
          pergunta()?.tipo === 'falha'
            ? 'Se sair agora, as últimas alterações se perdem.'
            : 'Sem um telefone válido, esse contato não fica salvo.'
        "
        [rotuloCancelar]="pergunta()?.tipo === 'falha' ? 'Continuar editando' : 'Corrigir'"
        [rotuloConfirmar]="pergunta()?.tipo === 'falha' ? 'Sair sem salvar' : 'Sair sem esse contato'"
        [perigoso]="pergunta()?.tipo === 'falha'"
        (cancelar)="responder(false)"
        (confirmar)="responder(true)"
      />
    </main>
  `,
})
export class EditarPacientePagina implements SaidaConfirmavel {
  private readonly pacientes = inject(PacientesStore);
  private readonly store = inject(TerapeutaStore);
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly documento = inject(DOCUMENT);
  private readonly avisos = inject(Avisos);
  private readonly injector = inject(Injector);
  private readonly campos = viewChild(CamposPacienteForm);
  private readonly rota = inject(ActivatedRoute);
  private readonly contatoNovo = this.rota.snapshot.queryParamMap.get('contato') === 'novo';

  readonly id = input.required<string>();

  protected readonly hoje = inject(Relogio).hoje();
  protected readonly textoInexistente = TEXTO_FICHA_INEXISTENTE;
  protected readonly paciente = computed(() => this.pacientes.pacientes().find((p) => p.id === this.id()));
  protected readonly aberto = computed(() => this.store.perfil() !== null);
  protected readonly rotaFicha = computed(() => `/terapeuta/pacientes/${this.id()}`);
  /** Só muda quando a ficha aparece ou é trocada: a gravação automática não refaz o formulário. */
  private readonly fichaNaTela = computed(() => (this.paciente() ? this.id() : ''));
  /** Preenchido ao abrir; depois, manda o que está na tela. */
  protected readonly form = linkedSignal<string, FormPaciente>({
    source: this.fichaNaTela,
    computation: () => {
      const p = untracked(this.paciente);
      return p ? formDoPaciente(p) : formVazio();
    },
  });
  /** Telefones que a pessoa já deixou pela metade (o erro só aparece ao sair do campo). */
  private readonly telefonesVistos = signal<ReadonlySet<string>>(new Set());
  protected readonly erros = computed<ErrosDoForm>(() => {
    const form = this.form();
    const vistos = this.telefonesVistos();
    const telefones = Object.fromEntries(
      contatosComErro(form)
        .filter((c) => vistos.has(c.id))
        .map((c) => [c.id, MENSAGENS_PACIENTE.telefone]),
    );
    return { nome: erroDoNome(form.nome), inicioEm: erroDoInicio(form.inicioEm, this.hoje), telefones };
  });
  protected readonly repetido = computed(() => nomeDuplicado(this.pacientes.pacientes(), this.form().nome, this.id()));
  private readonly estado = signal<Estado>('');
  protected readonly textoEstado = computed(() => TEXTO_DO_ESTADO[this.estado()]);
  protected readonly pergunta = signal<Pergunta | null>(null);
  protected readonly tituloDaPergunta = computed(() => {
    const p = this.pergunta();
    return p?.tipo === 'telefone'
      ? `O telefone de ${p.contato} está incompleto`
      : 'As últimas alterações não foram salvas';
  });

  private resposta: ((sim: boolean) => void) | null = null;
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private ultima: Promise<boolean> = Promise.resolve(true);
  private pedidos = 0;
  private alerta: number | null = null;

  constructor() {
    // O bloqueio "ao sair do app" esvazia os dados: o que falta grava antes (fase de captura).
    const aoEsconder = () => {
      if (this.documento.visibilityState === 'hidden' && this.temporizador !== null) void this.gravar();
    };
    this.documento.addEventListener('visibilitychange', aoEsconder, { capture: true });
    inject(DestroyRef).onDestroy(() => {
      this.documento.removeEventListener('visibilitychange', aoEsconder, { capture: true });
      this.cancelarEspera();
      this.fecharAlerta();
    });
    effect(() => {
      if (this.sessao.estado() !== 'desbloqueado') this.responder(true);
    });
    afterNextRender(() => {
      // Veio do "Adicionar contato" da ficha. Tira o pedido da URL: recarregar não cria outro bloco.
      if (!this.contatoNovo) return;
      this.campos()?.adicionar();
      void this.router.navigate([], { relativeTo: this.rota, replaceUrl: true });
    });
  }

  async podeSair(): Promise<boolean> {
    if (this.sessao.estado() !== 'desbloqueado' || !this.paciente()) return true;
    for (let contato = contatosComErro(this.form())[0]; contato; contato = contatosComErro(this.form())[0]) {
      if (!(await this.perguntar({ tipo: 'telefone', contato: this.nomeDo(contato) }))) {
        this.conferirTelefone(contato.id);
        this.focarErro();
        return false;
      }
      if (this.sessao.estado() !== 'desbloqueado') return true;
      const { id } = contato;
      this.form.update((f) => ({ ...f, contatos: f.contatos.filter((c) => c.id !== id) }));
    }
    if (await this.gravar()) return true;
    return this.perguntar({ tipo: 'falha' });
  }

  protected mudar(form: FormPaciente): void {
    this.form.set(form);
    const atual = this.paciente();
    if (!atual) return;
    this.cancelarEspera();
    if (mudaAFicha(camposParaAtualizar(form, atual, this.hoje), atual)) this.estado.set('salvando');
    this.temporizador = setTimeout(() => void this.gravar(), ATRASO_SALVAR_MS);
  }

  protected conferirTelefone(id: string): void {
    this.telefonesVistos.update((vistos) => new Set(vistos).add(id));
  }

  /** Como o voltar do cabeçalho: volta no histórico; aberta por link direto, vai para a ficha. */
  protected pronto(): void {
    const estado = this.documento.defaultView?.history.state as { navigationId?: number } | null;
    if ((estado?.navigationId ?? 0) > 1) this.location.back();
    else void this.router.navigateByUrl(this.rotaFicha(), { replaceUrl: true });
  }

  protected responder(sim: boolean): void {
    this.pergunta.set(null);
    this.resposta?.(sim);
    this.resposta = null;
  }

  private perguntar(pergunta: Pergunta): Promise<boolean> {
    this.responder(false);
    this.pergunta.set(pergunta);
    return new Promise((resolver) => (this.resposta = resolver));
  }

  /** Grava o que der; `false` se a gravação falhou. */
  private gravar(): Promise<boolean> {
    this.cancelarEspera();
    const atual = this.paciente();
    if (!atual) return Promise.resolve(true);
    const form = this.form();
    const campos = camposParaAtualizar(form, atual, this.hoje);
    const pendente = temErros({
      nome: erroDoNome(form.nome),
      inicioEm: erroDoInicio(form.inicioEm, this.hoje),
      telefones: Object.fromEntries(contatosComErro(form).map((c) => [c.id, ''])),
    });
    const terminou = (): void => {
      this.fecharAlerta();
      this.estado.update((e) => (pendente ? 'nao-salvo' : e === '' ? '' : 'salvo'));
    };
    if (!mudaAFicha(campos, atual)) {
      // Pode haver uma gravação em andamento com o mesmo conteúdo: o resultado é o dela.
      return this.ultima.then((ok) => {
        if (ok && this.temporizador === null) terminou();
        return ok;
      });
    }
    const pedido = ++this.pedidos;
    this.estado.set('salvando');
    this.ultima = this.pacientes.atualizarPaciente(atual.id, campos).then(
      () => {
        if (pedido === this.pedidos && this.temporizador === null) terminou();
        return true;
      },
      (erro) => {
        console.error('Falha ao salvar a ficha', erro);
        if (pedido === this.pedidos) this.falhou();
        return false;
      },
    );
    return this.ultima;
  }

  private falhou(): void {
    this.estado.set('nao-salvo');
    this.fecharAlerta();
    this.alerta = this.avisos.alerta(TEXTO_FALHA_FICHA, [
      { rotulo: ROTULO_TENTAR_DE_NOVO, executar: () => void this.gravar() },
    ]);
  }

  private nomeDo(contato: ContatoForm): string {
    const posicao = this.form().contatos.findIndex((c) => c.id === contato.id) + 1;
    return contato.nome.trim() || `Contato ${posicao}`;
  }

  private focarErro(): void {
    // Depois de o diálogo fechar, que devolve o foco a quem o abriu.
    afterNextRender(() => this.campos()?.focarPrimeiroErro(), { injector: this.injector });
  }

  private cancelarEspera(): void {
    if (this.temporizador !== null) clearTimeout(this.temporizador);
    this.temporizador = null;
  }

  private fecharAlerta(): void {
    if (this.alerta !== null) this.avisos.fechar(this.alerta);
    this.alerta = null;
  }
}
