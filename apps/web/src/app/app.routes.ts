import { inject } from '@angular/core';
import { Route, Router } from '@angular/router';
import { confirmarSaida, exigeConfiguracao, exigeDiaValido, exigeSemConfiguracao } from './core/guardas';
import { abreNoUltimoModo, anotaModoDiario } from './core/terapeuta/guardas-terapeuta';

export const appRoutes: Route[] = [
  {
    path: 'boas-vindas',
    title: 'Boas-vindas',
    canActivate: [exigeSemConfiguracao],
    loadComponent: () => import('./features/onboarding/onboarding').then((m) => m.OnboardingPagina),
  },
  // Só a abertura: escolhe entre o diário e o modo terapeuta.
  { path: '', pathMatch: 'full', canActivate: [abreNoUltimoModo], children: [] },
  {
    path: '',
    canActivate: [exigeConfiguracao, anotaModoDiario],
    children: [
      {
        // Telas principais (com o botão de menu no cabeçalho).
        path: '',
        children: [
          {
            path: 'hoje',
            title: 'Hoje',
            loadComponent: () => import('./features/hoje/hoje').then((m) => m.HojePagina),
          },
          {
            path: 'semana',
            title: 'Fechar a semana',
            loadComponent: () => import('./features/semana/semana').then((m) => m.SemanaPagina),
          },
          {
            path: 'historico',
            title: 'Histórico',
            loadComponent: () => import('./features/historico/historico').then((m) => m.HistoricoPagina),
          },
          // A antiga tela "Semanas" virou o Histórico: links e favoritos antigos continuam funcionando.
          { path: 'semana/anteriores', redirectTo: '/historico' },
          {
            path: 'semana/:inicio',
            title: 'Fechar a semana',
            loadComponent: () => import('./features/semana/semana').then((m) => m.SemanaPagina),
          },
          {
            path: 'exportar',
            title: 'Exportar',
            loadComponent: () => import('./features/exportar/exportar').then((m) => m.ExportarPagina),
          },
          {
            path: 'ajustes',
            title: 'Ajustes',
            loadComponent: () => import('./features/ajustes/ajustes').then((m) => m.AjustesPagina),
          },
          {
            path: 'habilidades',
            title: 'Guia de habilidades',
            loadComponent: () => import('./features/habilidades/habilidades').then((m) => m.HabilidadesPagina),
          },
          {
            path: 'ajustes/comportamentos',
            title: 'Meus comportamentos',
            loadComponent: () => import('./features/ajustes/comportamentos').then((m) => m.ComportamentosPagina),
          },
        ],
      },
      {
        path: 'dia/:data',
        title: 'Página do dia',
        canActivate: [exigeDiaValido],
        canDeactivate: [confirmarSaida],
        loadComponent: () => import('./features/dia/dia').then((m) => m.DiaPagina),
      },
      {
        // Link antigo do formulário: a resposta agora fica na própria linha da página.
        path: 'dia/:data/item/:id',
        redirectTo: ({ params }) =>
          inject(Router).createUrlTree(['/dia', params['data']], { queryParams: { c: params['id'] } }),
      },
      {
        // Link antigo do formulário: o novo comportamento-alvo agora é uma folha sobre a página.
        path: 'dia/:data/novo',
        redirectTo: ({ params }) =>
          inject(Router).createUrlTree(['/dia', params['data']], { queryParams: { novo: 1 } }),
      },
    ],
  },
  {
    // Modo terapeuta: fora do primeiro acesso do diário e fora do bundle inicial.
    path: 'terapeuta',
    loadChildren: () => import('./features/terapeuta/terapeuta.routes').then((m) => m.rotasTerapeuta),
  },
  { path: '**', redirectTo: 'hoje' },
];
