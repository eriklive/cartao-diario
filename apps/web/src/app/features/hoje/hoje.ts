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
import { exigeApoio, mudancasHabilidades, registrosDoDia } from '@cartao/shared/domain';
import { CartaoStore } from '../../core/dados/cartao-store';
import { Instalacao } from '../../core/plataforma/instalacao';
import { Relogio } from '../../core/relogio';
import { ApoioCvv, ApoioDestaque } from '../../ui/apoio';
import { ConviteInstalar } from '../../ui/convite-instalar';
import { Folha } from '../../ui/folha';
import { Icone } from '../../ui/icone';
import { LembreteBackup, backupPendente } from '../../ui/lembrete-backup';
import { MenuPrincipal } from '../../ui/menu-principal';

/**
 * Início: a primeira tela tem só o menu, a saudação, o "Novo registro" e o
 * apoio (destaque ou CVV discreto). Abaixo da dobra, por enquanto, só os
 * avisos (a lista "Últimos registros" da #6 entra no lugar deles).
 */
@Component({
  selector: 'cd-hoje',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MenuPrincipal, ApoioCvv, ApoioDestaque, ConviteInstalar, Folha, Icone, LembreteBackup],
  templateUrl: './hoje.html',
  styleUrl: './hoje.scss',
})
export class HojePagina {
  protected readonly store = inject(CartaoStore);
  protected readonly instalacao = inject(Instalacao);
  private readonly relogio = inject(Relogio);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly titulo = viewChild.required<ElementRef<HTMLElement>>('titulo');

  /** Folha "O que mudou nas habilidades" (montada do catálogo). */
  protected readonly mudancas = mudancasHabilidades();
  protected readonly folhaMudancas = signal(false);

  /** `Olá, {nome}`, ou `Olá!` se o nome ainda não estiver disponível. */
  protected readonly saudacao = computed(() => {
    const nome = this.store.perfil()?.nome?.trim();
    return nome ? `Olá, ${nome}` : 'Olá!';
  });

  /** "Me matar" com intensidade alta hoje: o apoio sobe para acima do "Novo registro". */
  protected readonly apoioEmDestaque = computed(() => {
    const hoje = this.store.hoje();
    return registrosDoDia(this.store.indice(), hoje).some((r) => {
      const c = this.store.comportamento(r.comportamentoId);
      return !!c && exigeApoio(r, c);
    });
  });

  protected readonly mostrarConvite = computed(() => this.instalacao.convidar() && !this.instalacao.dispensado());

  /** Mesma regra do `cd-lembrete-backup`: a seção só existe se ele for aparecer. */
  private readonly backupPendente = computed(
    () => backupPendente(this.store.temRegistros(), this.store.perfil()?.ultimoBackupEm, this.store.hoje()) !== null,
  );

  /** A seção "Avisos" (e a espiada) só existe com pelo menos um aviso. */
  protected readonly temAvisos = computed(
    () => this.store.avisoNomesPendente() || this.mostrarConvite() || this.backupPendente(),
  );

  /**
   * "Novo registro". Ponto de encaixe do fluxo da #4; por enquanto abre a
   * página de hoje. A data é a do toque, não a da abertura da tela: o relógio
   * é atualizado na hora, para a página do dia não achar que a data é futura
   * logo depois da meia-noite.
   */
  novoRegistro(): void {
    void this.router.navigate(['/dia', this.relogio.atualizar()]);
  }

  /** ✕ do aviso: some e não volta; o foco vai à saudação. */
  protected dispensarAvisoNomes(): void {
    void this.store.dispensarAvisoNomes();
    this.focarTitulo();
  }

  /** Abrir a folha já dispensa o aviso. */
  protected verMudancas(): void {
    this.folhaMudancas.set(true);
    void this.store.dispensarAvisoNomes();
  }

  /** "Entendi" ou Esc: fecha a folha e devolve o foco à saudação (o botão que abriu já sumiu). */
  protected fecharMudancas(): void {
    this.folhaMudancas.set(false);
    this.focarTitulo();
  }

  private focarTitulo(): void {
    afterNextRender(() => this.titulo().nativeElement.focus(), { injector: this.injector });
  }
}
