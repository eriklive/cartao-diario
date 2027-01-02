import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  TEXTO_BACKUP_VERSAO_NOVA,
  TEXTO_NAO_E_BACKUP_TERAPEUTA,
  abrirBackupCifrado,
  identificarArquivo,
} from '@cartao/shared/domain';
import type { DocumentoBase } from '@cartao/shared/models';
import { FocoDaTela } from '../../../core/foco-da-tela';
import {
  ArquivoParaRestaurar,
  ITERACOES_MINIMAS_RESTAURACAO,
  TAMANHO_MAXIMO_BACKUP_TERAPEUTA,
  documentosRestaurados,
  type ArquivoEscolhido,
} from '../../../core/terapeuta/restauracao';
import { SessaoTerapeuta, type Suporte } from '../../../core/terapeuta/sessao-terapeuta';
import { TerapeutaStore } from '../../../core/terapeuta/terapeuta-store';
import { formatarInstante } from '../../../core/tempo';
import { Avisos } from '../../../ui/avisos';
import { Cabecalho } from '../../../ui/cabecalho';
import { Dialogo } from '../../../ui/dialogo';
import { Icone } from '../../../ui/icone';
import { CampoSenha } from '../backup/campo-senha';
import { CriarPin, TEXTOS_SEM_SUPORTE } from '../criar-pin/criar-pin';
import { TEXTO_ARQUIVO_NAO_LIDO, TEXTO_BACKUP_DO_DIARIO, TEXTO_RESTAURADO, TEXTO_RESTAURADO_PIN_NOVO } from './textos';

interface Aberto {
  documentos: DocumentoBase[];
  exportadoEm: string;
  pacientes: number;
}

/**
 * Restaurar o `.backup` (RN25, RN31): arquivo, senha e confirmação. Com o modo
 * aberto, substitui com a chave atual; sem ele (PIN esquecido, aparelho novo),
 * o conteúdo fica só na memória desta tela até o PIN novo ser confirmado.
 */
@Component({
  selector: 'cd-restaurar-terapeuta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Cabecalho, CampoSenha, CriarPin, Dialogo, Icone],
  styles: `
    label.cd-botao:focus-within {
      outline: 2px solid var(--cd-primaria);
      outline-offset: 2px;
    }
    .nome-arquivo {
      overflow-wrap: anywhere;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
  `,
  template: `
    @if (passo() === 'pin') {
      <cd-criar-pin titulo="Crie um PIN novo" [salvar]="gravarComPinNovo" (sair)="voltarParaSenha()" />
    } @else {
      <main class="cd-tela">
        <cd-cabecalho titulo="Restaurar backup cifrado" voltarPara="/hoje" [voltarNoHistorico]="true" />
        <div class="cd-conteudo" [class.cd-conteudo--com-rodape]="passo() === 'senha'">
          @if (semSuporte(); as texto) {
            <p class="cd-aviso cd-aviso--alerta" role="alert">{{ texto }}</p>
          } @else if (passo() === 'arquivo') {
            <p>Escolha o arquivo .backup do modo terapeuta. Você vai precisar da senha dele.</p>
            <label class="cd-botao">
              <cd-icone nome="enviar" [tamanho]="20" />
              Escolher arquivo
              <input type="file" class="cd-visualmente-oculto" (change)="escolher($event)" />
            </label>
          } @else {
            <p class="nome-arquivo">Arquivo: {{ arquivo()?.nome }}</p>
            <form id="abrir-backup" (submit)="abrir($event)">
              <cd-campo-senha
                campoId="senha-do-backup"
                rotulo="Senha do backup"
                autocomplete="current-password"
                descritoPor="ajuda-senha"
                [(valor)]="senha"
                [desabilitado]="abrindo() || restaurando()"
              />
              <p id="ajuda-senha" class="cd-ajuda">
                É a senha criada ao fazer o backup, não o PIN. Sem a senha, o arquivo não abre.
              </p>
            </form>
          }
          @if (erro(); as texto) {
            <p class="cd-aviso cd-aviso--alerta" role="alert">{{ texto }}</p>
          }
        </div>
        @if (passo() === 'senha' && !semSuporte()) {
          <div class="cd-rodape">
            <div class="cd-rodape__interno">
              <button
                type="submit"
                form="abrir-backup"
                class="cd-botao cd-botao--primario cd-botao--largo"
                [disabled]="!senha() || abrindo() || restaurando()"
                [attr.aria-busy]="abrindo() || restaurando()"
              >
                {{ restaurando() ? 'Restaurando…' : abrindo() ? 'Abrindo…' : 'Abrir' }}
              </button>
            </div>
          </div>
        }
        <cd-dialogo
          [aberto]="confirmando()"
          [titulo]="temDados() ? 'Substituir os dados do modo?' : 'Restaurar este backup?'"
          [mensagem]="mensagem()"
          [rotuloConfirmar]="temDados() ? 'Substituir' : 'Continuar'"
          [perigoso]="temDados()"
          (cancelar)="cancelar()"
          (confirmar)="confirmar()"
        />
      </main>
    }
  `,
})
export class RestaurarPagina {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly store = inject(TerapeutaStore);
  private readonly router = inject(Router);
  private readonly avisos = inject(Avisos);
  private readonly foco = inject(FocoDaTela);
  private readonly injector = inject(Injector);
  private readonly iteracoesMinimas = inject(ITERACOES_MINIMAS_RESTAURACAO);
  private readonly campo = viewChild(CampoSenha);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly passo = signal<'arquivo' | 'senha' | 'pin'>('arquivo');
  protected readonly arquivo = signal<ArquivoEscolhido | null>(null);
  protected readonly senha = signal('');
  protected readonly erro = signal<string | null>(null);
  protected readonly abrindo = signal(false);
  protected readonly restaurando = signal(false);
  protected readonly confirmando = signal(false);
  protected readonly aberto = signal<Aberto | null>(null);
  protected readonly temDados = computed(() => this.sessao.estado() !== 'inexistente');
  private readonly suporte = signal<Suporte>('ok');
  protected readonly semSuporte = computed(() => {
    const s = this.suporte();
    return s === 'ok' ? null : TEXTOS_SEM_SUPORTE[s];
  });

  protected readonly mensagem = computed(() => {
    const aberto = this.aberto();
    if (!aberto) return '';
    const data = formatarInstante(aberto.exportadoEm);
    const pacientes = aberto.pacientes === 1 ? '1 paciente' : `${aberto.pacientes} pacientes`;
    const inicio = `Backup de ${data} · ${pacientes}.`;
    if (!this.temDados()) return `${inicio} Depois, você vai criar um PIN para este celular.`;
    return `${inicio} Os dados do modo neste celular serão trocados pelos do backup. O que foi registrado aqui depois de ${data.slice(0, 5)} se perde. Seu diário pessoal não muda.`;
  });

  constructor() {
    void this.sessao.suporteDisponivel().then((s) => this.suporte.set(s));
    const recebido = inject(ArquivoParaRestaurar).retirar();
    if (recebido) this.receber(recebido);
  }

  protected async escolher(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const escolhido = input.files?.[0];
    input.value = '';
    if (!escolhido) return;
    this.erro.set(null);
    if (escolhido.size > TAMANHO_MAXIMO_BACKUP_TERAPEUTA) {
      this.erro.set(TEXTO_NAO_E_BACKUP_TERAPEUTA);
      return;
    }
    let texto: string;
    try {
      texto = await escolhido.text();
    } catch {
      this.erro.set(TEXTO_ARQUIVO_NAO_LIDO);
      return;
    }
    this.receber({ nome: escolhido.name, texto });
  }

  protected async abrir(evento: Event): Promise<void> {
    evento.preventDefault();
    const arquivo = this.arquivo();
    if (!arquivo || !this.senha() || this.abrindo() || this.restaurando()) return;
    this.erro.set(null);
    this.abrindo.set(true);
    const abertura = await abrirBackupCifrado(arquivo.texto, this.senha(), this.iteracoesMinimas);
    this.abrindo.set(false);
    const documentos = abertura.ok ? documentosRestaurados(abertura.conteudo) : null;
    if (!abertura.ok || !documentos) {
      this.erro.set(abertura.ok ? TEXTO_NAO_E_BACKUP_TERAPEUTA : abertura.erro);
      // O texto fica no campo, selecionado, para corrigir (o campo volta a estar ativo antes).
      afterNextRender(() => this.campo()?.selecionar(), { injector: this.injector });
      return;
    }
    this.aberto.set({ documentos, ...abertura.resumo });
    this.confirmando.set(true);
  }

  protected cancelar(): void {
    this.confirmando.set(false);
    this.aberto.set(null);
  }

  protected async confirmar(): Promise<void> {
    const aberto = this.aberto();
    this.confirmando.set(false);
    if (!aberto || this.restaurando()) return;
    if (this.sessao.estado() !== 'desbloqueado') {
      this.passo.set('pin');
      return;
    }
    this.restaurando.set(true);
    try {
      await this.store.substituirTudo(aberto.documentos);
    } catch (erro) {
      this.restaurando.set(false);
      this.erro.set(erro instanceof Error ? erro.message : 'Não foi possível restaurar o backup.');
      return;
    }
    await this.concluir(TEXTO_RESTAURADO);
  }

  protected readonly gravarComPinNovo = async (pin: string): Promise<void> => {
    const aberto = this.aberto();
    if (!aberto) return;
    await this.sessao.restaurarComPinNovo(pin, aberto.documentos);
    await this.concluir(TEXTO_RESTAURADO_PIN_NOVO);
  };

  protected voltarParaSenha(): void {
    this.aberto.set(null);
    this.passo.set('senha');
    afterNextRender(() => this.elemento.nativeElement.querySelector<HTMLElement>('h1')?.focus(), {
      injector: this.injector,
    });
  }

  private receber(arquivo: ArquivoEscolhido): void {
    const tipo = identificarArquivo(arquivo.texto, this.iteracoesMinimas);
    if (tipo !== 'backup-terapeuta') {
      this.erro.set(
        tipo === 'backup-diario'
          ? TEXTO_BACKUP_DO_DIARIO
          : tipo === 'versao-nova'
            ? TEXTO_BACKUP_VERSAO_NOVA
            : TEXTO_NAO_E_BACKUP_TERAPEUTA,
      );
      return;
    }
    this.erro.set(null);
    this.arquivo.set(arquivo);
    this.passo.set('senha');
    afterNextRender(() => this.campo()?.focar(), { injector: this.injector });
  }

  private async concluir(texto: string): Promise<void> {
    this.senha.set('');
    this.aberto.set(null);
    this.avisos.info(texto);
    this.foco.focarTituloAoChegar();
    await this.router.navigateByUrl('/terapeuta', { replaceUrl: true });
  }
}
