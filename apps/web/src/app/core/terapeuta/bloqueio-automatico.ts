import { DOCUMENT } from '@angular/common';
import { EnvironmentInjector, Injectable, afterNextRender, inject } from '@angular/core';
import { deveBloquearAoVoltar, momentoDoAviso, tempoFora, type MarcaDeTempo } from '@cartao/shared/domain';
import { Avisos } from '../../ui/avisos';
import { Relogio } from '../relogio';
import { SessaoTerapeuta } from './sessao-terapeuta';

/** Classe no `<html>` que mostra a capa (`cd-capa-privacidade`) sem esperar o Angular. */
export const CLASSE_CAPA = 'cd-capa-ativa';
export const TEXTO_AVISO_INATIVIDADE = 'Sem uso há um tempo. O modo vai bloquear em 30 s.';

const EVENTOS_DE_USO = ['pointerdown', 'keydown', 'input', 'wheel'] as const;

/**
 * Cobre a tela e bloqueia o modo ao sair do app (RN12) e por falta de uso
 * (RN13). Ligado pelo `LayoutTerapeuta`, só enquanto o modo está aberto.
 * O tempo nunca é medido por um timer: timers param em segundo plano.
 */
@Injectable({ providedIn: 'root' })
export class BloqueioAutomatico {
  private readonly documento = inject(DOCUMENT);
  private readonly injector = inject(EnvironmentInjector);
  private readonly sessao = inject(SessaoTerapeuta);
  private readonly relogio = inject(Relogio);
  private readonly avisos = inject(Avisos);

  private ligado = false;
  private saida: MarcaDeTempo | null = null;
  private ultimoUso: MarcaDeTempo = { relogio: 0, monotonico: 0 };
  private intervalo: ReturnType<typeof setInterval> | undefined;
  private aviso: number | null = null;

  private readonly aoMudarVisibilidade = (): void => {
    if (this.documento.visibilityState === 'hidden') this.aoSair();
    else this.aoVoltar();
  };
  private readonly aoSair = (): void => {
    this.documento.documentElement.classList.add(CLASSE_CAPA);
    this.saida ??= this.marca();
  };
  private readonly aoVoltar = (): void => {
    const saida = this.saida;
    if (!saida) return;
    this.saida = null;
    if (deveBloquearAoVoltar(tempoFora(saida, this.marca()), this.sessao.bloqueio())) {
      // A capa só sai depois que a tela do PIN estiver desenhada (`parar`).
      this.sessao.bloquear('ausencia');
      return;
    }
    this.tirarCapa();
    this.contarDeNovo();
  };

  private readonly aoUsar = (evento: Event): void => {
    if (this.saida) return;
    // O computador dormiu sem avisar: o primeiro toque não pode renovar o prazo vencido.
    if (this.semUsoMs() >= this.sessao.bloqueio().semUsoMs) {
      this.sessao.bloquear('inatividade');
      return;
    }
    this.ultimoUso = this.marca();
    // Tocar dentro dos avisos não os remove antes de o clique chegar ao botão.
    const alvo = evento.target as Element | null;
    if (!alvo?.closest?.('cd-avisos')) this.fecharAviso();
  };

  iniciar(): void {
    if (this.ligado) return;
    this.ligado = true;
    const janela = this.documento.defaultView;
    this.documento.addEventListener('visibilitychange', this.aoMudarVisibilidade);
    janela?.addEventListener('pagehide', this.aoSair);
    janela?.addEventListener('pageshow', this.aoVoltar);
    for (const e of EVENTOS_DE_USO) this.documento.addEventListener(e, this.aoUsar, { capture: true, passive: true });
    this.contarDeNovo();
    this.intervalo = setInterval(() => this.conferirUso(), 1000);
    // Aberto já em segundo plano (ex.: saiu enquanto a tela carregava).
    if (this.documento.visibilityState === 'hidden') this.aoSair();
  }

  parar(): void {
    if (!this.ligado) return;
    this.ligado = false;
    const janela = this.documento.defaultView;
    this.documento.removeEventListener('visibilitychange', this.aoMudarVisibilidade);
    janela?.removeEventListener('pagehide', this.aoSair);
    janela?.removeEventListener('pageshow', this.aoVoltar);
    for (const e of EVENTOS_DE_USO) this.documento.removeEventListener(e, this.aoUsar, { capture: true });
    clearInterval(this.intervalo);
    this.saida = null;
    this.fecharAviso();
    // Depois de desenhar a próxima tela: até lá a capa esconde o que estava aberto.
    afterNextRender(() => this.tirarCapa(), { injector: this.injector });
  }

  private tirarCapa(): void {
    this.documento.documentElement.classList.remove(CLASSE_CAPA);
  }

  private marca(): MarcaDeTempo {
    return {
      relogio: this.relogio.agora().getTime(),
      monotonico: this.documento.defaultView?.performance.now() ?? 0,
    };
  }

  private semUsoMs(): number {
    return tempoFora(this.ultimoUso, this.marca());
  }

  private contarDeNovo(): void {
    this.ultimoUso = this.marca();
    this.fecharAviso();
  }

  private conferirUso(): void {
    if (this.saida) return;
    const config = this.sessao.bloqueio();
    const parado = this.semUsoMs();
    if (parado >= config.semUsoMs) {
      this.sessao.bloquear('inatividade');
    } else if (parado < momentoDoAviso(config)) {
      this.fecharAviso();
    } else if (this.aviso === null) {
      this.aviso = this.avisos.alerta(TEXTO_AVISO_INATIVIDADE, [
        { rotulo: 'Continuar usando', executar: () => this.contarDeNovo() },
      ]);
    }
  }

  private fecharAviso(): void {
    if (this.aviso === null) return;
    this.avisos.fechar(this.aviso);
    this.aviso = null;
  }
}
