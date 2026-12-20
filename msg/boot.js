/* Sociax Messenger : démarrage et navigation. */
(async () => {
  "use strict";
  const M = window.MSG, h = M.h;
  M.theme.apply(); M.look.apply();

  const fatal = (text, retry = true) => {
    M.$("#list").replaceChildren(h("div", { class: "side-empty" }, M.ic("info", 40), h("p", {}, text),
      retry ? h("button", { type: "button", class: "btn primary", onclick: () => location.reload() }, "Réessayer") : null));
  };

  let ok = false;
  try { ok = await M.init(); } catch (e) { fatal("Connexion impossible. Vérifie ta connexion Internet."); console.error(e); return; }
  if (!ok) return;

  M.thread.init();
  M.list.init();
  // Affichage immédiat avec ce qui est enregistré sur l'appareil, puis mise à jour par le réseau
  if (M.cache.loadChats()) M.list.draw();
  try { await M.loadChats(); }
  catch (e) { if (!M.chats.size) { fatal(M.net.online ? "Impossible de charger tes discussions : " + (e.message || e) : "Pas de connexion. Réessaie dès que le réseau revient."); } console.error(e); }
  M.startRealtime();
  M.loadFolders(); M.loadGifts();
  M.flushOutbox();
  if (window.SXPush) SXPush.refresh().catch(() => {});
  if (window.Platform) {
    Platform.ready();
    if (M.V3) Platform.registerPush(token => M.db.rpc("sx_device_register", { p_platform: Platform.name === "ios" ? "ios" : "android", p_token: token })).catch(() => {});
  }

  // Anciennes adresses (notifications, favoris) : messages.html?with=…, groupes.html?id=…, chat.html
  const keyFromUrl = () => {
    const q = new URLSearchParams(location.search);
    let key = "";
    if (q.get("with") && M.isUuid(q.get("with"))) key = "dm:" + q.get("with");
    else if (q.get("space") && M.isUuid(q.get("space"))) key = "space:" + q.get("space");
    else if (q.get("chat") === "room") key = "room";
    else if (q.get("chat") === "saved") key = "saved";
    else if (location.hash.length > 1) { try { key = decodeURIComponent(location.hash.slice(1)); } catch (e) { key = ""; } }
    return key;
  };
  const route = async first => {
    const key = keyFromUrl();
    if (key === "wallet" || key.startsWith("join:")) {
      history.replaceState(null, "", "app.html");
      if (key === "wallet" && M.V3) M.panels.wallet();
      else if (/^join:[0-9a-f]{16}$/i.test(key)) M.panels.joinInvite(key.slice(5));
      return;
    }
    if (key && key !== M.activeKey) await M.openChat(key);
    else if (!key && M.activeKey) M.closeChat();
    if (first) {
      const view = new URLSearchParams(location.search).get("view");
      if (view === "calls") M.panels.calls(); else if (view === "invites") M.panels.invites(); else if (view === "contacts") M.panels.newChat("Contacts");
      if (location.search) history.replaceState(null, "", "app.html" + (M.activeKey ? "#" + M.activeKey : ""));
    }
  };
  addEventListener("popstate", () => route(false));
  addEventListener("hashchange", () => route(false));
  await route(true);

  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (M.esc.run()) { e.preventDefault(); return; }
    if (M.activeKey && matchMedia("(min-width:900px)").matches && !e.defaultPrevented && !(document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName) && document.activeElement.value)) M.closeChat();
  });
  const loop = () => { if (!document.hidden && M.net.online) M.refreshChats(); setTimeout(loop, M.pollMs(15000)); };
  setTimeout(loop, M.pollMs(15000));
  // Raccourcis : Ctrl+K recherche · Alt+↑/↓ discussion précédente/suivante
  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); M.$("#q").focus(); M.$("#q").select(); }
    else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      const keys = [...M.$("#list").querySelectorAll(".row[data-key]")].map(r => r.dataset.key);
      if (!keys.length) return;
      e.preventDefault();
      const i = keys.indexOf(M.activeKey), n = e.key === "ArrowDown" ? Math.min(keys.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
      M.openChat(keys[n]);
    }
  });
  if (window.Platform) Platform.onBack(() => { if (M.esc.run()) return true; if (M.activeKey) { M.closeChat(); return true; } return false; });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(console.error);
})();
