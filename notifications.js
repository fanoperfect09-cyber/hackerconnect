
(() => {
  "use strict";

  const SUPABASE_URL = "https://fxprwvmhloiabgvrmoqu.supabase.co";
  const SUPABASE_KEY = "sb_publishable_z8ZvDDTvzNm4YSY_b7LucA_lWeZdnep";

  if (!window.supabase || document.getElementById("hc-notification-root")) return;

  const db = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true
      }
    }
  );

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
      border: 1px solid #16764d;
      background: #09251a;
      color: #00ff88;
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
      background: #0b1510;
      border: 1px solid #24533a;
      border-radius: 16px;
      box-shadow: 0 15px 45px #000b;
      color: #eafff2;
    }
    #hc-notification-panel.open { display: block; }
    .hc-notification-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 14px;
      border-bottom: 1px solid #1d3529;
    }
    .hc-notification-head strong { color: #00ff88; }
    #hc-notification-refresh {
      background: none;
      border: 0;
      color: #00ff88;
      cursor: pointer;
      font-size: 18px;
    }
    #hc-notification-list {
      overflow-y: auto;
      max-height: 365px;
    }
    .hc-notification-item {
      display: block;
      width: 100%;
      padding: 13px;
      text-align: left;
      color: #eafff2;
      background: transparent;
      border: 0;
      border-bottom: 1px solid #17291f;
      cursor: pointer;
    }
    .hc-notification-item:hover { background: #10251a; }
    .hc-notification-item.unread { background: #10271b; }
    .hc-notification-item strong {
      display: block;
      font-size: 13px;
      margin-bottom: 4px;
    }
    .hc-notification-item span {
      display: block;
      font-size: 12px;
      color: #a6bdb0;
      overflow-wrap: anywhere;
    }
    .hc-notification-item small {
      display: block;
      margin-top: 6px;
      color: #00d982;
      font-size: 10px;
    }
    .hc-notification-empty {
      padding: 25px 12px;
      text-align: center;
      color: #91a79b;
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
      <div id="hc-notification-list">
        <div class="hc-notification-empty">Chargement...</div>
      </div>
    </section>
    <button id="hc-notification-bell"
      aria-label="Ouvrir les notifications"
      aria-expanded="false">
      ♧
      <span id="hc-notification-count" hidden>0</span>
    </button>
  `;
  document.body.appendChild(root);

  const panel = document.getElementById("hc-notification-panel");
  const bell = document.getElementById("hc-notification-bell");
  const count = document.getElementById("hc-notification-count");
  const list = document.getElementById("hc-notification-list");
  const refresh = document.getElementById("hc-notification-refresh");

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
      title.textContent = notification.title || "HackerConnect";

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

  bell.addEventListener("click", async () => {
    const opened = panel.classList.toggle("open");
    bell.setAttribute("aria-expanded", String(opened));

    if (opened) await loadNotifications();
  });

  refresh.addEventListener("click", loadNotifications);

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
  }

  init().catch(error => {
    console.error("HackerConnect notifications:", error);
  });
})();
    
