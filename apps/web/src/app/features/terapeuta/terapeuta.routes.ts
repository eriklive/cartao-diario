import { inject } from '@angular/core';
import type { CanMatchFn, Route } from '@angular/router';
import { confirmarSaida } from '../../core/guardas';
import { exigeModoAtivo, exigeModoDesbloqueado, exigeModoInexistente } from '../../core/terapeuta/guardas-terapeuta';
import { SessaoTerapeuta } from '../../core/terapeuta/sessao-terapeuta';

/** Fora do layout do modo só quando não há o que proteger na tela: bloqueado ou inexistente. */
const semModoAberto: CanMatchFn = async () => {
  const sessao = inject(SessaoTerapeuta);
  await sessao.carregar();
  return sessao.estado() !== 'desbloqueado';
};

const restaurar = () => import('./restaurar/restaurar').then((m) => m.RestaurarPagina);

/** Rotas de `/terapeuta`. As portas (sem dado) não têm título próprio: a aba fica "Cartão Diário". */
export const rotasTerapeuta: Route[] = [
  {
    path: 'comecar',
    canActivate: [exigeModoInexistente],
    loadComponent: () => import('./comecar/comecar').then((m) => m.ComecarPagina),
  },
  {
    path: 'desbloquear',
    canActivate: [exigeModoAtivo],
    loadComponent: () => import('./desbloquear/desbloquear').then((m) => m.DesbloquearPagina),
  },
  {
    path: 'esqueci-pin',
    canActivate: [exigeModoAtivo],
    loadComponent: () => import('./esqueci-pin/esqueci-pin').then((m) => m.EsqueciPinPagina),
  },
  {
    path: 'recomecar',
    canActivate: [exigeModoAtivo],
    loadComponent: () => import('./recomecar/recomecar').then((m) => m.RecomecarPagina),
  },
  // Com o modo aberto, a mesma tela entra pelo layout (abaixo), com o bloqueio automático ligado.
  { path: 'restaurar', canMatch: [semModoAberto], loadComponent: restaurar },
  {
    path: '',
    canActivateChild: [exigeModoDesbloqueado],
    loadComponent: () => import('./layout-terapeuta').then((m) => m.LayoutTerapeuta),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Início',
        loadComponent: () => import('./inicio/inicio').then((m) => m.InicioTerapeutaPagina),
      },
      {
        path: 'pacientes',
        title: 'Pacientes',
        loadComponent: () => import('./pacientes/pacientes').then((m) => m.PacientesPagina),
      },
      {
        path: 'pacientes/novo',
        title: 'Novo paciente',
        canDeactivate: [confirmarSaida],
        loadComponent: () => import('./paciente-form/novo').then((m) => m.NovoPacientePagina),
      },
      {
        path: 'pacientes/:id',
        title: 'Ficha',
        loadComponent: () => import('./ficha/ficha').then((m) => m.FichaPacientePagina),
      },
      {
        path: 'pacientes/:id/editar',
        title: 'Editar ficha',
        canDeactivate: [confirmarSaida],
        loadComponent: () => import('./paciente-form/editar').then((m) => m.EditarPacientePagina),
      },
      {
        path: 'sobre',
        title: 'Sobre o modo terapeuta',
        loadComponent: () => import('./sobre/sobre').then((m) => m.SobreTerapeutaPagina),
      },
      {
        path: 'ajustes',
        title: 'Ajustes',
        loadComponent: () => import('./ajustes/ajustes').then((m) => m.AjustesTerapeutaPagina),
      },
      {
        path: 'ajustes/trocar-pin',
        title: 'Trocar PIN',
        loadComponent: () => import('./trocar-pin/trocar-pin').then((m) => m.TrocarPinPagina),
      },
      {
        path: 'ajustes/backup',
        title: 'Backup cifrado',
        loadComponent: () => import('./backup/backup').then((m) => m.BackupTerapeutaPagina),
      },
      {
        path: 'ajustes/backup/fazer',
        title: 'Fazer backup cifrado',
        loadComponent: () => import('./backup/fazer-backup').then((m) => m.FazerBackupPagina),
      },
      {
        path: 'ajustes/desativar',
        title: 'Desativar modo terapeuta',
        loadComponent: () => import('./desativar/desativar').then((m) => m.DesativarModoPagina),
      },
      { path: 'restaurar', title: 'Restaurar backup', loadComponent: restaurar },
      {
        path: 'ajustes/bloqueio',
        title: 'Bloqueio automático',
        loadComponent: () => import('./ajustes/bloqueio').then((m) => m.BloqueioAutomaticoPagina),
      },
    ],
  },
];
