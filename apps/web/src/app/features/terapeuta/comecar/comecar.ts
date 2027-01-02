import { DOCUMENT, Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { NOME_TERAPEUTA_MAX } from '@cartao/shared/models';
import { FocoDaTela } from '../../../core/foco-da-tela';
import { Instalacao } from '../../../core/plataforma/instalacao';
import { BloqueioAutomatico } from '../../../core/terapeuta/bloqueio-automatico';
import { ModoJaExiste } from '../../../core/terapeuta/cofre-terapeuta';
import { ROTA_INICIO_MODO } from '../../../core/terapeuta/guardas-terapeuta';
import { PacientesStore } from '../../../core/terapeuta/pacientes';
import { SessaoTerapeuta } from '../../../core/terapeuta/sessao-terapeuta';
import { Avisos } from '../../../ui/avisos';
import { Icone } from '../../../ui/icone';
import { CriarPin } from '../criar-pin/criar-pin';
import { destinoDaOrigem } from './origem';

/** Ativação do modo em 3 passos: Sobre, PIN e nome. Nada é gravado antes de "Criar PIN". */
@Component({
  selector: 'cd-comecar-terapeuta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CriarPin, Icone],
  templateUrl: './comecar.html',
  styleUrl: '../criar-pin/criar-pin.scss',
})
export class ComecarPagina {
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly pacientes = inject(PacientesStore);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly documento = inject(DOCUMENT);
  private readonly foco = inject(FocoDaTela);
  private readonly avisos = inject(Avisos);
  private readonly injector = inject(Injector);
  private readonly bloqueio = inject(BloqueioAutomatico);
  private readonly instalacao = inject(Instalacao);
  private readonly origem = destinoDaOrigem(inject(ActivatedRoute).snapshot.queryParamMap.get('de'));
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');

  protected readonly passo = signal<'sobre' | 'pin' | 'nome'>('sobre');
  protected readonly nome = signal('');
  protected readonly salvando = signal(false);
  protected readonly maximoNome = NOME_TERAPEUTA_MAX;
  protected readonly avisoIos = () => this.instalacao.ehIos && !this.instalacao.instalado();

  constructor() {
    this.focarTitulo();
    inject(DestroyRef).onDestroy(() => {
      if (this.passo() !== 'nome') return;
      this.bloqueio.parar();
      // Saiu do modo antes do nome (ex.: voltar do sistema): como sair dele para o diário.
      const destino = this.router.currentNavigation()?.finalUrl?.toString();
      if (destino && !destino.startsWith(ROTA_INICIO_MODO)) this.sessao.bloquear('diario');
    });
    // No passo do nome o modo já está aberto: se bloquear, vai para o PIN.
    effect(() => {
      if (this.passo() !== 'nome' || this.sessao.estado() === 'desbloqueado') return;
      if (this.router.currentNavigation()) return;
      untracked(() => void this.router.navigateByUrl(ROTA_INICIO_MODO, { replaceUrl: true }));
    });
  }

  protected continuar(): void {
    this.passo.set('pin');
  }

  protected voltarAoSobre(): void {
    this.passo.set('sobre');
    this.focarTitulo();
  }

  protected readonly criar = async (pin: string): Promise<void> => {
    try {
      await this.sessao.criar(pin);
    } catch (erro) {
      // Criado em outra aba enquanto esta preenchia: o caminho é digitar o PIN.
      if (!(erro instanceof ModoJaExiste)) throw erro;
      await this.router.navigateByUrl('/terapeuta/desbloquear', { replaceUrl: true });
      return;
    }
    this.passo.set('nome');
    this.bloqueio.iniciar();
    this.focarTitulo();
  };

  protected agoraNao(): void {
    if (this.origem) {
      void this.router.navigateByUrl(this.origem, { replaceUrl: true });
      return;
    }
    const estado = this.documento.defaultView?.history.state as { navigationId?: number } | null;
    if ((estado?.navigationId ?? 0) > 1) this.location.back();
    else void this.router.navigateByUrl('/hoje', { replaceUrl: true });
  }

  protected async comecar(evento: Event): Promise<void> {
    evento.preventDefault();
    if (this.salvando()) return;
    if (this.nome().trim()) {
      this.salvando.set(true);
      try {
        await this.pacientes.definirNome(this.nome());
      } catch (erro) {
        this.salvando.set(false);
        this.avisos.falha(erro);
        return;
      }
    }
    await this.irParaOInicio();
  }

  protected async irParaOInicio(): Promise<void> {
    this.foco.focarTituloAoChegar();
    await this.router.navigateByUrl(ROTA_INICIO_MODO, { replaceUrl: true });
  }

  private focarTitulo(): void {
    afterNextRender(() => this.titulo()?.nativeElement.focus(), { injector: this.injector });
  }
}
