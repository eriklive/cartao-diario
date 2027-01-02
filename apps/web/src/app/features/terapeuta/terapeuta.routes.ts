import type { Route } from '@angular/router';
import { exigeModoAtivo, exigeModoDesbloqueado, exigeModoInexistente } from '../../core/terapeuta/guardas-terapeuta';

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
        path: 'ajustes/bloqueio',
        title: 'Bloqueio automático',
        loadComponent: () => import('./ajustes/bloqueio').then((m) => m.BloqueioAutomaticoPagina),
      },
    ],
  },
];
