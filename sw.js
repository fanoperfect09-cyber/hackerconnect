
const CACHE_NAME = "sociax-v2";
const OFFLINE_PAGE = "/offline.html";

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      cache.add(OFFLINE_PAGE)
    )
  );

  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => /^(hackerconnect|fanoverse|sociax)-/.test(key) && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    )
  );

  self.clients.claim();
});

// Fonctionnement hors connexion
self.addEventListener("fetch", event => {
  const request = event.request;

  if (
    request.method !== "GET" ||
    request.mode !== "navigate"
  ) return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone();

          caches.open(CACHE_NAME).then(cache => {
            cache.put(request, copy);
          });
        }

        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);

        return cached || await caches.match(OFFLINE_PAGE);
      })
  );
});

// Réception des notifications Push (site fermé, téléphone verrouillé)
self.addEventListener("push", event => {
  let data = {};

  try {
    data = event.data ? event.data.json() : {};
  } catch (error) {
    data = {
      title: "Sociax",
      body: event.data ? event.data.text() : "Nouvelle notification"
    };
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
    data: {
      url: data.url || "/index.html",
      kind: data.kind || "default"
    }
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

  const target = new URL(
    event.notification.data?.url || "/index.html",
    self.location.origin
  );

  if (target.origin !== self.location.origin) return;

  event.waitUntil((async () => {
    const windowClients = await clients.matchAll({
      type: "window",
      includeUncontrolled: true
    });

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
