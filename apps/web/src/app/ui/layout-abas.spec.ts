import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { LayoutAbas } from './layout-abas';
import type { Aba } from './nav-inferior';

@Component({ template: 'tela' })
class Tela {}

const ABAS: Aba[] = [
  { rota: '/t', rotulo: 'Início', icone: 'hoje', exata: true, prefixos: ['/t'] },
  { rota: '/t/ajustes', rotulo: 'Ajustes', icone: 'ajustes', exata: false, prefixos: ['/t/ajustes'] },
];

describe('cd-layout-abas', () => {
  async function abrir(url: string) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 't', component: LayoutAbas, data: { abas: ABAS }, children: [{ path: '', component: Tela }] },
          { path: '', component: LayoutAbas, children: [{ path: 'hoje', component: Tela }] },
        ]),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    harness.detectChanges();
    return [...(harness.routeNativeElement as HTMLElement).querySelectorAll('nav a')].map((a) => a.textContent?.trim());
  }

  it('sem dado de rota, usa as abas do diário', async () => {
    expect(await abrir('/hoje')).toEqual(['Hoje', 'Semana', 'Exportar', 'Ajustes']);
  });

  it('com data.abas, usa as abas da rota', async () => {
    expect(await abrir('/t')).toEqual(['Início', 'Ajustes']);
  });
});
