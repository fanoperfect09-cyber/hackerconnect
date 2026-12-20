// Sociax : démarrage hors connexion, cache de l'application, notifications Push.
// Les données (messages, profils…) ne sont JAMAIS mises en cache ici : elles viennent toujours de Supabase.
const CACHE_NAME = "sociax-v4";
const OFFLINE_PAGE = "/offline.html";
// Coque de l'application : permet d'ouvrir la messagerie même sans réseau
const SHELL = [
  OFFLINE_PAGE, "/app.html", "/msg/messenger.css", "/msg/platform.js", "/msg/core.js", "/msg/ui.js", "/msg/list.js",
  "/msg/thread.js", "/msg/panels.js", "/msg/extras.js", "/msg/boot.js", "/common.js", "/calls.js", "/push.js",
  "/icon.svg", "/fv-192.png", "/manifest.webmanifest"
];
const CDN = ["https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Un fichier manquant ne doit pas empêcher l'installation
    await Promise.all(SHELL.map(u => cache.add(u).catch(() => {})));
    await Promise.all(CDN.map(u => fetch(u, { mode: "no-cors" }).then(r => cache.put(u, r)).catch(() => {})));
  })());
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(key => /^(hackerconnect|fanoverse|sociax)-/.test(key) && key !== CACHE_NAME).map(key => caches.delete(key)))
    )
  );
  self.clients.claim();
});

// Fichiers statiques : on répond tout de suite avec la copie locale et on la met à jour en arrière-plan.
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const fresh = fetch(request).then(res => { if (res && (res.ok || res.type === "opaque")) cache.put(request, res.clone()); return res; }).catch(() => null);
  return cached || (await fresh) || Response.error();
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (CDN.includes(request.url)) { event.respondWith(staleWhileRevalidate(request)); return; }
  if (url.origin !== self.location.origin) return;   // Supabase et le reste : directement le réseau

  // Pages : réseau d'abord (toujours à jour), copie locale si hors connexion
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) { const copy = response.clone(); caches.open(CACHE_NAME).then(cache => cache.put(request, copy)); }
          return response;
        })
        .catch(async () => (await caches.match(request)) || (await caches.match(url.pathname)) || (await caches.match(OFFLINE_PAGE)))
    );
    return;
  }
  if (["script", "style", "image", "font", "manifest"].includes(request.destination)) event.respondWith(staleWhileRevalidate(request));
});

// Réception des notifications Push (site fermé, téléphone verrouillé)
self.addEventListener("push", event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (error) {
    data = { title: "Sociax", body: event.data ? event.data.text() : "Nouvelle notification" };
  }

  const isCall = data.kind === "call";
  const title = data.title || "Sociax";
  const options = {
    body: data.body || "Tu as une nouvelle notification.",
    icon: "/fv-192.png",
    badge: "/fv-192.png",
    // Un tag propre à chaque notification (ou à chaque appel) : elles ne s'écrasent plus entre elles.
    tag: data.tag || "sociax-" + Date.now(),
    renotify: true,
    timestamp: Date.now(),
    // Un appel reste affiché jusqu'au clic et fait vibrer longtemps.
    requireInteraction: isCall,
    vibrate: isCall ? [500, 250, 500, 250, 500, 250, 500, 250, 500] : [200, 100, 200],
    actions: isCall ? [{ action: "answer", title: data.video ? "Répondre (vidéo)" : "Répondre" }] : [],
    data: { url: data.url || "/app.html", kind: data.kind || "default" }
  };

  event.waitUntil((async () => {
    // Site déjà ouvert et visible : il affiche lui-même la notification ou l'appel.
    // Exception Apple : Safari exige qu'un push affiche toujours quelque chose.
    const apple = /iPhone|iPad|iPod|Macintosh/.test(self.navigator.userAgent || "");
    const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
    if (!apple && windows.some(w => w.visibilityState === "visible")) return;
    await self.registration.showNotification(title, options);
  })());
});

// Ouverture au clic sur une notification (ou sur « Répondre »)
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/app.html", self.location.origin);
  if (target.origin !== self.location.origin) return;

  event.waitUntil((async () => {
    const windowClients = await clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windowClients) {
      try {
        await client.focus();
        if ("navigate" in client) await client.navigate(target.href);
        return;
      } catch (error) {
        // cette fenêtre ne répond plus : on essaie la suivante, puis on en ouvre une
      }
    }
    await clients.openWindow(target.href);
  })());
});
