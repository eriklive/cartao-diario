import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { validarSenhaBackup } from '@cartao/shared/domain';
import { BackupTerapeuta } from '../../../core/terapeuta/backup-terapeuta';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { Avisos } from '../../../ui/avisos';
import { Cabecalho } from '../../../ui/cabecalho';
import { Icone } from '../../../ui/icone';
import { CampoSenha } from './campo-senha';

export const TEXTO_SENHA_E_PIN = 'A senha do backup não pode ser o seu PIN. Use uma frase que só você saiba.';
export const TEXTO_SENHAS_DIFERENTES = 'As duas senhas não são iguais.';
export const TEXTO_BACKUP_FALHOU = 'Não foi possível gerar o backup. Tente de novo.';

/** Criar a senha do backup e gerar o arquivo (RN27, RN28). A senha não é guardada. */
@Component({
  selector: 'cd-fazer-backup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Cabecalho, CampoSenha, Icone, RouterLink],
  styles: `
    .cd-conteudo {
      padding-bottom: 160px;
    }
    .aviso {
      display: flex;
      gap: 10px;
    }
    .guardei {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 44px;
      font-weight: 700;
      cursor: pointer;
    }
    .guardei input {
      width: 22px;
      height: 22px;
      flex-shrink: 0;
      accent-color: var(--cd-primaria);
    }
    .cd-rodape__interno {
      flex-direction: column;
      gap: 4px;
    }
  `,
  template: `
    <main class="cd-tela">
      <cd-cabecalho titulo="Fazer backup cifrado" voltarPara="/terapeuta/ajustes/backup" />
      <div class="cd-conteudo">
        <p id="regra-senha">
          Crie uma senha só para este backup. Use 12 caracteres ou mais; uma frase comprida é mais fácil de lembrar.
        </p>
        <cd-campo-senha
          campoId="senha-backup"
          rotulo="Senha do backup"
          descritoPor="regra-senha dica-senha"
          [valor]="senha()"
          [desabilitado]="cifrando()"
          (valorChange)="digitar($event)"
        />
        <p class="cd-ajuda" id="dica-senha" aria-live="polite">{{ dica() }}</p>
        @if (erroSenha(); as texto) {
          <p class="cd-erro-campo" role="alert">{{ texto }}</p>
        }
        <cd-campo-senha
          campoId="repeticao-backup"
          rotulo="Digite a senha de novo"
          [valor]="repeticao()"
          [desabilitado]="cifrando()"
          (valorChange)="repeticao.set($event)"
          (saiu)="saiuDaRepeticao.set(true)"
        />
        @if (diferentes()) {
          <p class="cd-erro-campo" role="alert">{{ textoDiferentes }}</p>
        }
        <p class="cd-ajuda">Você pode guardar a senha no gerenciador de senhas do celular.</p>
        <div class="cd-aviso cd-aviso--alerta aviso">
          <cd-icone nome="alerta" [tamanho]="18" />
          <p>Sem esta senha, ninguém abre este arquivo, nem o app. Guarde-a num lugar seguro, fora deste celular.</p>
        </div>
        <label class="guardei">
          <input
            type="checkbox"
            [checked]="guardei()"
            [disabled]="cifrando()"
            (change)="guardei.set($any($event.target).checked)"
          />
          <span>Guardei a senha num lugar seguro.</span>
        </label>
      </div>
      <div class="cd-rodape">
        <div class="cd-rodape__interno">
          <button
            type="button"
            class="cd-botao cd-botao--primario cd-botao--largo"
            [disabled]="!pronto() || cifrando()"
            [attr.aria-busy]="cifrando()"
            (click)="gerar()"
          >
            {{ cifrando() ? 'Cifrando…' : 'Gerar backup cifrado' }}
          </button>
          <a class="cd-botao cd-botao--texto" routerLink="/terapeuta/ajustes/backup">Cancelar</a>
        </div>
      </div>
    </main>
  `,
})
export class FazerBackupPagina {
  private readonly backup = inject(BackupTerapeuta);
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly router = inject(Router);
  private readonly avisos = inject(Avisos);

  protected readonly textoDiferentes = TEXTO_SENHAS_DIFERENTES;
  protected readonly senha = signal('');
  protected readonly repeticao = signal('');
  protected readonly guardei = signal(false);
  protected readonly cifrando = signal(false);
  protected readonly erroSenha = signal<string | null>(null);
  protected readonly saiuDaRepeticao = signal(false);

  /** A tela já saiu (Cancelar, voltar ou o modo bloqueou): nada mais é gerado nem entregue. */
  private saiu = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.saiu = true));
  }

  private readonly problema = computed(() => validarSenhaBackup(this.senha(), this.repeticao()));
  protected readonly dica = computed(() => {
    if (!this.senha()) return '';
    const problema = this.problema();
    if (problema && problema !== 'diferentes') {
      return problema.faltam === 1 ? 'Falta 1 caractere' : `Faltam ${problema.faltam} caracteres`;
    }
    return 'Tamanho bom.';
  });
  /** Enquanto a repetição ainda é o começo da senha, a pessoa está digitando: sem erro. */
  protected readonly diferentes = computed(() => {
    const repeticao = this.repeticao();
    if (!repeticao || repeticao === this.senha()) return false;
    return this.saiuDaRepeticao() || !this.senha().startsWith(repeticao);
  });
  protected readonly pronto = computed(() => this.problema() === null && this.guardei());

  protected digitar(senha: string): void {
    this.senha.set(senha);
    this.erroSenha.set(null);
  }

  protected async gerar(): Promise<void> {
    if (!this.pronto() || this.cifrando()) return;
    const senha = this.senha();
    this.erroSenha.set(null);
    this.cifrando.set(true);
    try {
      if (await this.sessao.senhaAbreCofre(senha)) {
        this.erroSenha.set(TEXTO_SENHA_E_PIN);
        this.cifrando.set(false);
        return;
      }
      if (this.saiu) return;
      const resultado = await this.backup.fazer(senha, () => this.saiu);
      // Cancelou o compartilhar: fica aqui, com as senhas preenchidas.
      if (resultado === 'cancelado') {
        this.cifrando.set(false);
        return;
      }
      this.avisos.info(resultado === 'baixado' ? 'Backup salvo em Downloads.' : 'Backup salvo.');
    } catch (erro) {
      if (this.saiu) return;
      console.error('Falha ao gerar o backup', erro);
      this.avisos.erro(TEXTO_BACKUP_FALHOU);
      this.cifrando.set(false);
      return;
    }
    // O menu de compartilhar pode ter bloqueado o modo: aí a tela do PIN já está a caminho.
    if (this.sessao.estado() === 'desbloqueado') {
      await this.router.navigateByUrl('/terapeuta/ajustes/backup', { replaceUrl: true });
    }
  }
}
