import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { nomeDuplicado } from '@cartao/shared/domain';
import type { SaidaConfirmavel } from '../../../core/guardas';
import { Relogio } from '../../../core/relogio';
import { PacientesStore } from '../../../core/terapeuta/pacientes';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { Avisos } from '../../../ui/avisos';
import { Cabecalho } from '../../../ui/cabecalho';
import { Dialogo } from '../../../ui/dialogo';
import { AvisosDePaciente } from '../avisos-de-paciente';
import { CamposPacienteForm } from './campos-paciente';
import {
  SEM_ERROS,
  camposDoForm,
  errosDoForm,
  formVazio,
  temConteudo,
  temErros,
  type FormPaciente,
} from './formulario';
import { ROTULO_TENTAR_DE_NOVO, TEXTO_FALHA_FICHA, textoFichaCriada } from './textos';

/**
 * Cadastro de paciente. A ficha só é gravada em "Salvar paciente"; até lá, o
 * que foi digitado fica num rascunho cifrado, que sobrevive ao bloqueio.
 */
@Component({
  selector: 'cd-novo-paciente',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Cabecalho, CamposPacienteForm, Dialogo],
  template: `
    <main class="cd-tela">
      <cd-cabecalho
        titulo="Novo paciente"
        selo="Modo terapeuta"
        voltarPara="/terapeuta/pacientes"
        [voltarNoHistorico]="true"
      />
      <div class="cd-conteudo cd-conteudo--com-rodape">
        <cd-campos-paciente
          [valor]="form()"
          [erros]="erros()"
          [repetido]="repetido()"
          [hoje]="hoje"
          (valorChange)="mudar($event)"
        />
      </div>
      <div class="cd-rodape">
        <div class="cd-rodape__interno">
          <button
            type="button"
            class="cd-botao cd-botao--primario cd-botao--largo"
            [attr.aria-busy]="salvando()"
            (click)="salvar()"
          >
            {{ salvando() ? 'Salvando…' : 'Salvar paciente' }}
          </button>
        </div>
      </div>
      <cd-dialogo
        [aberto]="confirmando()"
        titulo="Descartar este cadastro?"
        mensagem="O que você digitou não será guardado."
        rotuloCancelar="Continuar cadastro"
        rotuloConfirmar="Descartar"
        [perigoso]="true"
        (cancelar)="responder(false)"
        (confirmar)="descartar()"
      />
    </main>
  `,
})
export class NovoPacientePagina implements SaidaConfirmavel {
  private readonly pacientes = inject(PacientesStore);
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly router = inject(Router);
  private readonly avisos = inject(Avisos);
  private readonly avisosDePaciente = inject(AvisosDePaciente);
  private readonly campos = viewChild.required(CamposPacienteForm);

  protected readonly hoje = inject(Relogio).hoje();
  protected readonly form = signal<FormPaciente>(this.inicial());
  protected readonly erros = signal(SEM_ERROS);
  protected readonly salvando = signal(false);
  protected readonly confirmando = signal(false);
  protected readonly repetido = computed(
    () => !this.salvando() && nomeDuplicado(this.pacientes.pacientes(), this.form().nome),
  );

  private salvo = false;
  private resposta: ((sair: boolean) => void) | null = null;
  private alerta: number | null = null;

  constructor() {
    // Bloqueou com a pergunta aberta: sai dela (o rascunho fica) e a guarda leva ao PIN.
    effect(() => {
      if (this.sessao.estado() !== 'desbloqueado') this.responder(true);
    });
    inject(DestroyRef).onDestroy(() => this.fecharAlerta());
  }

  podeSair(): boolean | Promise<boolean> {
    if (this.salvo || this.sessao.estado() !== 'desbloqueado' || !temConteudo(this.form())) return true;
    this.responder(false);
    this.confirmando.set(true);
    return new Promise((resolver) => (this.resposta = resolver));
  }

  protected responder(sair: boolean): void {
    this.confirmando.set(false);
    this.resposta?.(sair);
    this.resposta = null;
  }

  protected async descartar(): Promise<void> {
    await this.pacientes.descartarRascunho().catch((erro) => console.error('Falha ao apagar o rascunho', erro));
    this.responder(true);
  }

  protected mudar(form: FormPaciente): void {
    this.form.set(form);
    // Os erros já mostrados somem conforme são corrigidos.
    if (temErros(this.erros())) this.erros.set(this.errosQueRestam(form));
    if (this.salvando()) return;
    this.pacientes.guardarRascunho(form).catch((erro) => console.error('Falha ao guardar o rascunho', erro));
  }

  protected async salvar(): Promise<void> {
    if (this.salvando()) return;
    const erros = errosDoForm(this.form(), this.hoje);
    this.erros.set(erros);
    if (temErros(erros)) {
      this.campos().focarPrimeiroErro();
      return;
    }
    this.salvando.set(true);
    this.fecharAlerta();
    const campos = camposDoForm(this.form());
    let id: string;
    try {
      id = await this.pacientes.criarPaciente(campos);
    } catch (erro) {
      console.error('Falha ao salvar a ficha', erro);
      this.salvando.set(false);
      this.alerta = this.avisos.alerta(TEXTO_FALHA_FICHA, [
        { rotulo: ROTULO_TENTAR_DE_NOVO, executar: () => void this.salvar() },
      ]);
      return;
    }
    this.salvo = true;
    this.avisosDePaciente.info(textoFichaCriada(campos.nome));
    await this.router.navigate(['/terapeuta/pacientes', id], { replaceUrl: true });
  }

  private errosQueRestam(form: FormPaciente) {
    const antes = this.erros();
    const agora = errosDoForm(form, this.hoje);
    const telefones = Object.fromEntries(Object.entries(agora.telefones).filter(([id]) => antes.telefones[id]));
    return { nome: antes.nome && agora.nome, inicioEm: antes.inicioEm && agora.inicioEm, telefones };
  }

  private inicial(): FormPaciente {
    const rascunho = this.pacientes.rascunho();
    if (!rascunho) return formVazio();
    const { nome, inicioEm, observacao, contatos } = rascunho;
    return { nome, inicioEm, observacao, contatos };
  }

  private fecharAlerta(): void {
    if (this.alerta !== null) this.avisos.fechar(this.alerta);
    this.alerta = null;
  }
}
