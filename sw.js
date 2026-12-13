const V = 'mt-v51', FICHIERS = ['./', 'index.html', 'manifest.webmanifest', 'nexusmt-icon-192-1.png', 'nexusmt-icon-512-1.png', 'nexusmt-icon-maskable-512-1.png', 'nexusmt-apple-180.png'];
const RACINE = new URL('./', self.location).pathname;
// Une page n'est mise en cache que si c'est bien l'application, complète (ni portail Wi-Fi, ni page d'erreur, ni téléchargement coupé).
const estApp = (t) => t.includes('name="mt-version"') && t.includes('<!--mt-fin-->'); // « mt-fin » : dernière ligne de la page
const page = (t) => new Response(t, { headers: { 'content-type': 'text/html; charset=utf-8' } });
const ranger = (c, t) => Promise.all([c.put('./', page(t)), c.put('index.html', page(t))]);
const telecharger = async (mode) => { const r = await fetch('./', { cache: mode }); const t = r.ok ? await r.text() : ''; return estApp(t) ? t : null; };

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const t = await telecharger('reload'); // « reload » : jamais l'ancienne copie du cache HTTP
  if (!t) throw new Error('Application incomplète : l\'ancienne version est conservée.');
  const c = await caches.open(V);
  await ranger(c, t);
  await Promise.all(FICHIERS.slice(2).map((f) => c.add(new Request(f, { cache: 'reload' })).catch(() => {})));
  await self.skipWaiting();
})()));

// Seuls les anciens caches de cette application (préfixe « mt- ») sont supprimés.
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('mt-') && n !== V).map((n) => caches.delete(n)))).then(() => self.clients.claim())));

// Vérifie en arrière-plan si la page publiée a changé ; elle sera utilisée à la prochaine ouverture.
const perimees = new Set(); // pages affichées avec l'ancienne version pendant que la nouvelle arrivait
async function actualiser(id) {
  try {
    const t = await telecharger('no-cache'); if (!t) return null;
    const version = /name="mt-version" content="([^"]+)"/.exec(t)?.[1] || null;
    const c = await caches.open(V), ancien = await c.match('index.html');
    if (ancien && (await ancien.text()) === t) return version;
    await ranger(c, t);
    perimees.add(id);
    (await self.clients.matchAll({ type: 'window' })).forEach((x) => x.postMessage('nouvelle-version'));
    return version;
  } catch { return null; } // hors connexion : la version en cache reste utilisée
}

// La page demande, une fois prête, si elle a été servie avec une version dépassée.
self.addEventListener('message', (e) => {
  if (e.data === 'version ?' && perimees.has(e.source?.id)) e.source.postMessage('nouvelle-version');
  // Bouton « Vérifier maintenant » : télécharge la page publiée et répond avec son numéro de version.
  if (e.data === 'verifier') e.waitUntil(actualiser(e.source.id).then((v) => e.source.postMessage({ verif: v })));
});

self.addEventListener('fetch', (e) => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(caches.open(V).then(async (c) => (await c.match(q, { ignoreSearch: true })) || fetch(q).catch(async () => (q.mode === 'navigate' && (await c.match('index.html'))) || Response.error())));
  if (q.mode === 'navigate' && (u.pathname === RACINE || u.pathname === RACINE + 'index.html')) e.waitUntil(actualiser(e.resultingClientId));
});
