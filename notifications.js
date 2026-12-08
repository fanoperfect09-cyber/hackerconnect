
(() => {
  "use strict";

  const SUPABASE_URL = "https://fxprwvmhloiabgvrmoqu.supabase.co";
  const SUPABASE_KEY = "sb_publishable_z8ZvDDTvzNm4YSY_b7LucA_lWeZdnep";

  if (!window.supabase || document.getElementById("hc-notification-root")) return;

  // Même client que le reste du site (common.js) : une seule session, pas d'avertissement dans la console.
  const db = window.SX?.db || window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true
    }
  });

  const style = document.createElement("style");
  style.textContent = `
    #hc-notification-root {
      position: fixed;
      right: 18px;
      bottom: 22px;
      z-index: 99999;
      font-family: Arial, sans-serif;
    }
    #hc-notification-bell {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      border: 1px solid #61522b;
      background: #171612;
      color: #e4b125;
      font-size: 23px;
      cursor: pointer;
      box-shadow: 0 5px 25px #0009;
      position: relative;
    }
    #hc-notification-count {
      position: absolute;
      top: -5px;
      right: -5px;
      min-width: 20px;
      height: 20px;
      border-radius: 20px;
      background: #ff475e;
      color: white;
      font-size: 11px;
      font-weight: bold;
      display: grid;
      place-items: center;
      padding: 0 5px;
    }
    #hc-notification-panel {
      display: none;
      position: absolute;
      right: 0;
      bottom: 68px;
      width: min(350px, calc(100vw - 28px));
      max-height: 440px;
      overflow: hidden;
      background: #100f0d;
      border: 1px solid #524525;
      border-radius: 16px;
      box-shadow: 0 15px 45px #000b;
      color: #f7f6f2;
    }
    #hc-notification-panel.open { display: block; }
    .hc-notification-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 14px;
      border-bottom: 1px solid #292720;
    }
    .hc-notification-head strong { color: #e4b125; }
    #hc-notification-refresh {
      background: none;
      border: 0;
      color: #e4b125;
      cursor: pointer;
      font-size: 18px;
    }
    #hc-push-enable {
      display: block;
      width: calc(100% - 24px);
      margin: 12px;
      padding: 11px;
      border: 1px solid #e4b125;
      border-radius: 9px;
      background: #171612;
      color: #e4b125;
      font-weight: bold;
      cursor: pointer;
    }
    #hc-push-status {
      padding: 0 12px 10px;
      color: #c5bb9e;
      font-size: 12px;
    }
    #hc-notification-list {
      overflow-y: auto;
      max-height: 300px;
    }
    .hc-notification-item {
      display: block;
      width: 100%;
      padding: 13px;
      text-align: left;
      color: #f7f6f2;
      background: transparent;
      border: 0;
      border-bottom: 1px solid #201e19;
      cursor: pointer;
    }
    .hc-notification-item.unread { background: #1c1a16; }
    .hc-notification-item strong {
      display: block;
      font-size: 13px;
      margin-bottom: 4px;
    }
    .hc-notification-item span {
      display: block;
      font-size: 12px;
      color: #c5bb9e;
      overflow-wrap: anywhere;
    }
    .hc-notification-item small {
      display: block;
      margin-top: 6px;
      color: #e4b125;
      font-size: 10px;
    }
    .hc-notification-empty {
      padding: 25px 12px;
      text-align: center;
      color: #b5a883;
      font-size: 13px;
    }
    @media(max-width:480px) {
      #hc-notification-root { right: 13px; bottom: 16px; }
    }
  `;

  document.head.appendChild(style);

  const root = document.createElement("div");
  root.id = "hc-notification-root";
  root.innerHTML = `
    <section id="hc-notification-panel" aria-label="Notifications">
      <div class="hc-notification-head">
        <strong>Mes notifications</strong>
        <button id="hc-notification-refresh" aria-label="Actualiser">↻</button>
      </div>
      <button id="hc-push-enable">Activer les notifications Push</button>
      <div id="hc-push-status" aria-live="polite"></div>
      <div id="hc-notification-list">
        <div class="hc-notification-empty">Chargement...</div>
      </div>
    </section>
    <button id="hc-notification-bell"
      aria-label="Ouvrir les notifications"
      aria-expanded="false">
      🔔
      <span id="hc-notification-count" hidden>0</span>
    </button>
  `;

  document.body.appendChild(root);

  const panel = document.getElementById("hc-notification-panel");
  const bell = document.getElementById("hc-notification-bell");
  const count = document.getElementById("hc-notification-count");
  const list = document.getElementById("hc-notification-list");
  const refresh = document.getElementById("hc-notification-refresh");
  const pushButton = document.getElementById("hc-push-enable");
  const pushStatus = document.getElementById("hc-push-status");

  let currentUser = null;
  let channel = null;
  let notifications = [];

  function safeUrl(value) {
    try {
      const url = new URL(value || "/index.html", location.origin);
      if (url.origin !== location.origin) return "/index.html";
      return url.pathname + url.search + url.hash;
    } catch {
      return "/index.html";
    }
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";

    return date.toLocaleString("fr-FR", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function updateCount() {
    const unread = notifications.filter(n => !n.read_at).length;
    count.textContent = unread > 99 ? "99+" : String(unread);
    count.hidden = unread === 0;
  }

  function render() {
    updateCount();
    list.replaceChildren();

    if (!notifications.length) {
      const empty = document.createElement("div");
      empty.className = "hc-notification-empty";
      empty.textContent = "Tu n'as pas encore de notifications.";
      list.appendChild(empty);
      return;
    }

    notifications.forEach(notification => {
      const button = document.createElement("button");
      button.className =
        "hc-notification-item" + (!notification.read_at ? " unread" : "");

      const title = document.createElement("strong");
      title.textContent = notification.title || "FANOVERSE";

      const body = document.createElement("span");
      body.textContent = notification.body || "Nouvelle activité.";

      const date = document.createElement("small");
      date.textContent = formatDate(notification.created_at);

      button.append(title, body, date);

      button.addEventListener("click", async () => {
        if (!notification.read_at) {
          const { error } = await db
            .from("notifications")
            .update({ read_at: new Date().toISOString() })
            .eq("id", notification.id)
            .eq("recipient_id", currentUser.id);

          if (error) {
            console.error("Lecture notification:", error);
            return;
          }
        }

        location.href = safeUrl(notification.url);
      });

      list.appendChild(button);
    });
  }

  async function loadNotifications() {
    if (!currentUser) return;

    list.textContent = "Chargement...";

    const { data, error } = await db
      .from("notifications")
      .select("id,type,title,body,url,read_at,created_at")
      .eq("recipient_id", currentUser.id)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) {
      console.error("Chargement notifications:", error);
      list.textContent = "Impossible de charger les notifications.";
      return;
    }

    notifications = data || [];
    render();
  }

  function listenRealtime() {
    if (channel || !currentUser) return;

    channel = db
      .channel("hc-notifications-" + currentUser.id)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: "recipient_id=eq." + currentUser.id
        },
        payload => {
          notifications.unshift(payload.new);
          notifications = notifications.slice(0, 30);
          render();
        }
      )
      .subscribe();
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding)
      .replace(/-/g, "+")
      .replace(/_/g, "/");

    const raw = atob(base64);
    const output = new Uint8Array(raw.length);

    for (let i = 0; i < raw.length; i++) {
      output[i] = raw.charCodeAt(i);
    }

    return output;
  }

  async function savePushSubscription(subscription) {
    const json = subscription.toJSON();

    if (!json.keys || !json.keys.p256dh || !json.keys.auth) {
      throw new Error("Les clés de l'abonnement Push sont manquantes.");
    }

    // La fonction serveur rattache l'appareil au compte connecté, même s'il servait à un autre compte avant.
    const { error } = await db.rpc("fv_push_save", {
      p_endpoint: subscription.endpoint,
      p_p256dh: json.keys.p256dh,
      p_auth: json.keys.auth,
      p_ua: navigator.userAgent
    });

    if (error) throw error;
  }

  // La clé publique vient du serveur : elle correspond toujours à celle qui signe les envois.
  async function syncSubscription(registration) {
    const { data: key, error } = await db.rpc("fv_vapid_public");
    if (error || !key) throw new Error("Clé de notification indisponible. Réessaie plus tard.");
    const wanted = urlBase64ToUint8Array(key);

    let subscription = await registration.pushManager.getSubscription();
    const used = subscription?.options?.applicationServerKey;
    if (used && new Uint8Array(used).join() !== wanted.join()) {
      await subscription.unsubscribe();
      subscription = null;
    }
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: wanted
      });
    }
    await savePushSubscription(subscription);
  }

  async function enablePush() {
    if (!currentUser) {
      pushStatus.textContent = "Connecte-toi pour activer les notifications.";
      return;
    }

    if (!("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)) {
      pushStatus.textContent =
        "Ton navigateur ne prend pas en charge les notifications Push.";
      return;
    }

    pushButton.disabled = true;
    pushButton.textContent = "Activation en cours...";
    pushStatus.textContent = "";

    try {
      const permission = await Notification.requestPermission();

      if (permission !== "granted") {
        throw new Error(
          permission === "denied"
            ? "Autorisation refusée. Active les notifications dans les paramètres du navigateur."
            : "Autorisation non accordée."
        );
      }

      await navigator.serviceWorker.register("/sw.js", {
        scope: "/"
      });

      const registration = await navigator.serviceWorker.ready;

      await syncSubscription(registration);

      pushButton.textContent = "Notifications activées ✓";
      pushStatus.textContent =
        "Ce téléphone est enregistré pour recevoir les notifications.";
    } catch (error) {
      console.error("Activation Push:", error);
      pushStatus.textContent =
        error.message || "Impossible d'activer les notifications.";
      pushButton.textContent = "Réessayer l'activation";
    } finally {
      pushButton.disabled = false;
    }
  }

  bell.addEventListener("click", async () => {
    const opened = panel.classList.toggle("open");
    bell.setAttribute("aria-expanded", String(opened));

    if (opened) await loadNotifications();
  });

  refresh.addEventListener("click", loadNotifications);
  pushButton.addEventListener("click", enablePush);

  async function init() {
    const { data, error } = await db.auth.getSession();

    if (error || !data.session) {
      root.remove();
      return;
    }

    currentUser = data.session.user;

    await loadNotifications();
    listenRealtime();

    db.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        root.remove();
      }
    });

    // Déjà autorisé : on répare l'abonnement sans rien demander au membre.
    const pushReady = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const installed = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

    if (!pushReady) {
      // iPhone / iPad : Apple n'active les notifications que pour une app ajoutée à l'écran d'accueil.
      if (ios && !installed) {
        pushStatus.textContent = "Sur iPhone : ouvre Sociax dans Safari, touche Partager puis « Sur l'écran d'accueil », et ouvre l'app depuis l'icône pour activer les notifications.";
      }
      return;
    }

    if (Notification.permission === "granted") {
      pushButton.textContent = "Activer / vérifier les notifications";
      try {
        await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        await syncSubscription(await navigator.serviceWorker.ready);
        pushButton.textContent = "Notifications activées ✓";
      } catch (error) {
        console.error("Abonnement Push:", error);
        pushStatus.textContent = error.message || "Notifications non synchronisées. Touche le bouton pour réessayer.";
        pushButton.textContent = "Réessayer l'activation";
      }
    } else if (Notification.permission === "default") {
      // Pas encore choisi : on ouvre le panneau une seule fois pour proposer d'activer messages et appels.
      let seen = false;
      try { seen = localStorage.getItem("sx_push_hint") === "1"; localStorage.setItem("sx_push_hint", "1"); } catch (e) {}
      if (!seen) {
        pushStatus.textContent = "Active les notifications pour recevoir messages et appels, même quand Sociax est fermé.";
        panel.classList.add("open");
        bell.setAttribute("aria-expanded", "true");
      }
    }
  }

  init().catch(error => {
    console.error("FANOVERSE notifications:", error);
  });
})();
  
