import { expect, type Page } from '@playwright/test';

/** Espera o service worker assumir a página e terminar de baixar o app. */
export async function esperarAppEmCache(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }));
    }
  });
  // Todo o grupo "app" do ngsw.json (inclusive o pdfmake) precisa estar no cache.
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const manifesto = await (
            await fetch(new URL(`ngsw.json?ngsw-cache-bust=${Math.random()}`, document.baseURI))
          ).json();
          const urls: string[] = manifesto.assetGroups.find((g: { name: string }) => g.name === 'app').urls;
          const nome = (await caches.keys()).find((n) => n.endsWith(':assets:app:cache'));
          if (!nome) return false;
          const guardados = new Set((await (await caches.open(nome)).keys()).map((r) => new URL(r.url).pathname));
          return urls.every((u) => guardados.has(u));
        }),
      { timeout: 30_000 },
    )
    .toBe(true);
}
