/* Sociax Messenger : panneau de gauche (liste des discussions, dossiers, recherche). */
(() => {
  "use strict";
  const M = window.MSG, h = M.h;
  const L = M.list = { folder: "all", archived: false, query: "" };
  let searchSeq = 0, searchTimer = null;

  const FOLDERS = [
    ["all", "Toutes", () => true],
    ["dm", "Personnelles", c => c.type === "dm" || c.type === "saved"],
    ["group", "Groupes", c => c.type === "group" || c.type === "community" || c.type === "room"],
    ["channel", "Chaînes", c => c.type === "channel"],
    ["unread", "Non lues", c => c.unread > 0]
  ];
  const allFolders = () => [...FOLDERS, ...M.folders.map(f => ["f:" + f.id, f.name, c => f.chat_keys.includes(c.key), f])];
  const sortKey = c => c.at || c.last?.at || "";
  const sorted = list => list.sort((a, b) => (M.pref(b.key).pinned ? 1 : 0) - (M.pref(a.key).pinned ? 1 : 0) || sortKey(b).localeCompare(sortKey(a)));

  const visible = () => [...M.chats.values()].filter(c => !!M.pref(c.key).archived === L.archived);
  const isOnline = c => c.type === "dm" && c.rel === "accepted" && M.online.has(c.peerId);

  function preview(c) {
    const act = c.key === M.activeKey;
    const draft = !act && M.draft.get(c.key);
    if (act && M.typingNow().length) return h("span", { class: "typing" }, c.type === "dm" ? "écrit…" : "quelqu’un écrit…");
    if (draft) return [h("span", { class: "draft" }, "Brouillon : "), draft.replace(/\s+/g, " ").slice(0, 100)];
    if (c.type === "dm" && c.rel === "pending:me") return "Invitation envoyée";
    if (c.last) return c.last.text || "…";
    if (c.type === "saved") return "Notes, liens et fichiers pour toi";
    if (c.type === "dm") return "Écris le premier message";
    if (c.type === "channel") return "Aucune publication";
    return c.description || "Aucun message";
  }

  function row(c) {
    const p = M.pref(c.key), act = c.key === M.activeKey;
    const av = M.avatar(c, 54);
    if (isOnline(c)) av.append(h("i", { class: "online" }));
    const tick = c.last?.mine && c.type === "dm" ? h("span", { class: "tick" + (c.last.read ? " read" : "") }, M.ic(c.last.read ? "checks" : "check", 17)) : null;
    const when = c.last?.at ? M.t.list(c.last.at) : "";
    const badge = c.unread
      ? h("span", { class: "badge" + (p.muted ? " muted" : "") }, p.marked_unread && !c.last ? "" : c.unread > 99 ? "99+" : String(c.unread))
      : p.pinned ? h("span", { class: "pin" }, M.ic("pin", 18)) : null;
    const el = h("div", { class: "row" + (act ? " active" : ""), role: "button", tabindex: "0", "data-key": c.key },
      av,
      h("div", { class: "row-main" },
        h("div", { class: "row-top" },
          h("span", { class: "row-title" }, c.type === "channel" ? M.ic("channel", 15) : c.type === "group" ? M.ic("users", 15) : null, h("b", {}, c.title)),
          p.muted ? h("span", { class: "mute" }, M.ic("bellOff", 15)) : null,
          h("span", { class: "row-time" }, tick, when)),
        h("div", { class: "row-bot" }, h("span", { class: "row-prev" }, preview(c)), badge)));
    el.addEventListener("click", () => M.openChat(c.key));
    el.addEventListener("keydown", e => { if (e.key === "Enter") M.openChat(c.key); });
    el.addEventListener("contextmenu", e => { e.preventDefault(); rowMenu(c, e.clientX, e.clientY); });
    let t, moved = false;
    el.addEventListener("touchstart", e => { moved = false; const tt = e.touches[0]; t = setTimeout(() => { if (!moved) { navigator.vibrate?.(10); rowMenu(c, tt.clientX, tt.clientY); } }, 520); }, { passive: true });
    el.addEventListener("touchmove", () => { moved = true; clearTimeout(t); }, { passive: true });
    el.addEventListener("touchend", () => clearTimeout(t));
    return el;
  }

  function rowMenu(c, x, y) {
    const p = M.pref(c.key);
    M.ui.menu([
      { icon: "pin", label: p.pinned ? "Détacher" : "Épingler en haut", onclick: () => M.setPref(c.key, { pinned: !p.pinned }) },
      { icon: p.muted ? "bell" : "bellOff", label: p.muted ? "Activer les notifications" : "Couper les notifications", onclick: () => M.setPref(c.key, { muted: !p.muted }) },
      { icon: "archive", label: p.archived ? "Sortir des archives" : "Archiver", onclick: () => { M.setPref(c.key, { archived: !p.archived, pinned: false }); M.ui.toast(p.archived ? "Discussion rétablie" : "Discussion archivée"); } },
      c.unread ? { icon: "check", label: "Marquer comme lue", onclick: () => M.markRead(c) } : { icon: "mail", label: "Marquer comme non lue", onclick: () => { c.unread = 1; M.setPref(c.key, { marked_unread: true }); M.emit("chats"); } }
    ], { x, y });
  }

  /* ───────── dossiers ───────── */
  function longPress(el, fn) {
    let t, moved = false;
    el.addEventListener("touchstart", e => { moved = false; const p = e.touches[0]; t = setTimeout(() => { if (!moved) { navigator.vibrate?.(10); fn(p.clientX, p.clientY); } }, 520); }, { passive: true });
    el.addEventListener("touchmove", () => { moved = true; clearTimeout(t); }, { passive: true });
    el.addEventListener("touchend", () => clearTimeout(t));
  }
  function folderMenu(f, x, y) {
    M.ui.menu([
      { icon: "edit", label: "Modifier le dossier", onclick: () => M.panels.folderEditor(f) },
      { icon: "trash", label: "Supprimer le dossier", danger: true, onclick: async () => {
        if (!(await M.ui.confirm({ title: "Supprimer le dossier ?", text: "« " + f.name + " » sera supprimé. Les discussions ne sont pas touchées.", ok: "Supprimer", danger: true }))) return;
        try { await M.deleteFolder(f.id); if (L.folder === "f:" + f.id) L.folder = "all"; } catch (e) { M.ui.toast(e.message || "Erreur"); }
      } }
    ], { x, y });
  }
  function drawNet() {
    const bar = M.$("#netbar"); if (!bar) return;
    const n = M.outbox.filter(i => !i.error).length;
    let t = "";
    if (!M.net.online) t = "En attente du réseau…" + (n ? " (" + n + " message" + (n > 1 ? "s" : "") + " à envoyer)" : "");
    else if (n) t = "Envoi de " + n + " message" + (n > 1 ? "s" : "") + "…";
    else if (M.slow() && M.dataSaver()) t = "Connexion lente · économie de données";
    bar.hidden = !t; bar.textContent = t; bar.className = M.net.online ? "net-ok" : "net-off";
  }
  L.drawNet = drawNet;
  function drawFolders() {
    const all = [...M.chats.values()].filter(c => !M.pref(c.key).archived);
    const bar = M.$("#folders");
    const fl = allFolders();
    const counts = fl.map(([, , test]) => all.filter(c => test(c) && c.unread && !M.pref(c.key).muted).length);
    const sig = L.folder + "|" + L.archived + "|" + counts.join() + "|" + M.folders.map(f => f.id + f.name).join();
    if (sig === L.fsig) return;
    L.fsig = sig;
    const tabs = fl.map(([id, label, , f], i) => {
      const n = counts[i];
      const b = h("button", { type: "button", role: "tab", class: "folder" + (L.folder === id && !L.archived ? " on" : ""), "aria-selected": String(L.folder === id), onclick: () => { L.folder = id; L.archived = false; draw(); } },
        h("span", {}, label), n && id !== "unread" ? h("span", { class: "fbadge" }, String(n)) : null);
      if (f) { b.addEventListener("contextmenu", e => { e.preventDefault(); folderMenu(f, e.clientX, e.clientY); }); longPress(b, (x, y) => folderMenu(f, x, y)); }
      return b;
    });
    if (M.V3) tabs.push(h("button", { type: "button", class: "folder add", "aria-label": "Nouveau dossier", title: "Nouveau dossier", onclick: () => M.panels.folderEditor() }, M.ic("plus", 18)));
    bar.replaceChildren(...tabs);
  }

  /* ───────── liste ───────── */
  function draw() {
    drawFolders();
    const box = M.$("#list");
    // Pas de redessin si rien n'a changé : évite de perdre un clic en cours et les sauts d'affichage
    const test0 = (allFolders().find(f => f[0] === L.folder) || FOLDERS[0])[2];
    const sig = JSON.stringify([L.folder, L.archived, M.activeKey, M.invites.length, M.typingNow().length,
      sorted(visible().filter(c => L.archived || test0(c))).map(c => [c.key, c.title, c.url, c.last?.text, c.last?.at, c.last?.read, c.unread, M.pref(c.key).pinned, M.pref(c.key).muted, isOnline(c), c.rel, M.draft.get(c.key)]),
      [...M.chats.values()].filter(c => M.pref(c.key).archived).map(c => [c.key, c.unread])]);
    if (sig === L.sig) return;
    L.sig = sig;
    const nodes = [];
    if (L.archived) {
      nodes.push(h("button", { type: "button", class: "back-bar", onclick: () => { L.archived = false; draw(); } }, M.ic("back", 20), h("span", {}, "Discussions archivées")));
    } else {
      if (M.invites.length && L.folder === "all") {
        nodes.push(h("div", { class: "row", role: "button", tabindex: "0", onclick: () => M.panels.invites() },
          h("div", { class: "av av-invite", style: "--s:54px" }, M.ic("mail", 26)),
          h("div", { class: "row-main" },
            h("div", { class: "row-top" }, h("span", { class: "row-title" }, h("b", {}, "Invitations"))),
            h("div", { class: "row-bot" }, h("span", { class: "row-prev" }, M.invites.length === 1 ? "1 personne veut discuter avec toi" : M.invites.length + " personnes veulent discuter avec toi"), h("span", { class: "badge" }, String(M.invites.length))))));
      }
      const arch = [...M.chats.values()].filter(c => M.pref(c.key).archived);
      if (arch.length) {
        const n = arch.reduce((s, c) => s + (c.unread ? 1 : 0), 0);
        nodes.push(h("div", { class: "row", role: "button", tabindex: "0", onclick: () => { L.archived = true; draw(); } },
          h("div", { class: "av av-archive", style: "--s:54px" }, M.ic("archive", 26)),
          h("div", { class: "row-main" },
            h("div", { class: "row-top" }, h("span", { class: "row-title" }, h("b", {}, "Archivées"))),
            h("div", { class: "row-bot" }, h("span", { class: "row-prev" }, arch.map(c => c.title).slice(0, 3).join(", ")), n ? h("span", { class: "badge muted" }, String(n)) : null))));
      }
    }
    const test = (allFolders().find(f => f[0] === L.folder) || FOLDERS[0])[2];
    const rows = sorted(visible().filter(c => L.archived || test(c)));
    rows.forEach(c => nodes.push(row(c)));
    if (!rows.length && !M.invites.length) {
      nodes.push(h("div", { class: "side-empty" }, M.ic(L.folder === "unread" ? "check" : "mail", 40),
        h("p", {}, L.folder === "unread" ? "Tout est lu." : "Aucune discussion ici."),
        L.folder === "all" || L.folder === "dm" ? h("small", {}, "Cherche le pseudo exact d’un membre pour lui écrire.") : null));
    }
    box.replaceChildren(...nodes);
    const total = [...M.chats.values()].filter(c => !M.pref(c.key).muted && !M.pref(c.key).archived).reduce((s, c) => s + (c.unread ? 1 : 0), 0);
    document.title = (total ? `(${total}) ` : "") + "Sociax";
  }
  L.draw = draw;

  /* ───────── recherche ───────── */
  function resultRow(av, title, sub, onclick) {
    const el = h("div", { class: "row", role: "button", tabindex: "0" }, av, h("div", { class: "row-main" },
      h("div", { class: "row-top" }, h("span", { class: "row-title" }, h("b", {}, title))),
      h("div", { class: "row-bot" }, h("span", { class: "row-prev" }, sub))));
    el.addEventListener("click", onclick);
    el.addEventListener("keydown", e => { if (e.key === "Enter") onclick(); });
    return el;
  }
  const clearSearch = () => { M.$("#q").value = ""; setQuery(""); };
  const section = t => h("div", { class: "sec" }, t);

  async function globalSearch(q, seq) {
    const [m, s, ms] = await Promise.all([
      M.db.rpc("fv_find_user", { p_pseudo: q }),
      M.db.from("spaces").select("id,kind,name,description,owner_id,parent_id,created_at").ilike("name", "%" + q.replace(/[%_\\,()]/g, " ").trim() + "%").limit(15),
      M.V3 ? M.db.rpc("sx_search_messages", { p_q: q }) : { data: [] }
    ]);
    const hits = (ms && ms.data) || [];
    await M.loadPeople(hits.map(r => r.author));
    if (seq !== searchSeq) return;
    const box = M.$("#results"), old = M.$("#globalRes");
    old?.remove();
    const nodes = [];
    const people = (m.data || []).filter(u => u.id !== M.me);
    if (people.length) {
      nodes.push(section("Membres"));
      people.forEach(u => nodes.push(resultRow(M.avatar({ title: u.pseudo, seed: u.id, url: u.avatar_url }, 46), u.pseudo, "Membre", () => { clearSearch(); M.openChat("dm:" + u.id); })));
    }
    const sp = (s.data || []).filter(x => !M.chats.has("space:" + x.id));
    if (sp.length) {
      nodes.push(section("Groupes, chaînes et communautés"));
      const lab = { group: "Groupe", channel: "Chaîne", community: "Communauté" };
      sp.forEach(x => nodes.push(resultRow(M.avatar({ title: x.name, seed: x.id }, 46), x.name, (lab[x.kind] || "Espace") + (x.description ? " · " + x.description : ""), () => { clearSearch(); M.openChat("space:" + x.id); })));
    }
    if (hits.length) {
      nodes.push(section("Messages"));
      for (const r of hits) {
        const c = M.chats.get(r.chat_key);
        nodes.push(resultRow(M.avatar(c || { title: "?", seed: r.chat_key }, 46), c ? c.title : "Discussion", (r.author === M.me ? "Toi" : M.person(r.author).pseudo) + " : " + String(r.content).replace(/\s+/g, " ").slice(0, 90),
          () => { clearSearch(); M.openChat(r.chat_key).then(() => M.thread.jump && M.thread.jump(r.id)); }));
      }
    }
    if (!nodes.length && !box.querySelector(".row")) nodes.push(h("div", { class: "side-empty" }, M.ic("search", 40), h("p", {}, "Aucun résultat"), h("small", {}, "Pour trouver un membre, tape son pseudo exact.")));
    box.append(h("div", { id: "globalRes" }, nodes));
  }

  function setQuery(q) {
    L.query = q.trim();
    const on = !!L.query;
    M.$("#list").hidden = on; M.$("#results").hidden = !on; M.$("#folders").hidden = on;
    M.$("#qClear").hidden = !on;
    clearTimeout(searchTimer);
    if (!on) { L.sig = ""; draw(); return; }
    const low = L.query.toLowerCase(), seq = ++searchSeq;
    const local = [...M.chats.values()].filter(c => c.title.toLowerCase().includes(low) || (c.last?.text || "").toLowerCase().includes(low));
    M.$("#results").replaceChildren(...(local.length ? [section("Discussions"), ...sorted(local).map(c => { const r = row(c); r.addEventListener("click", clearSearch); return r; })] : []));
    if (L.query.length >= 2) searchTimer = setTimeout(() => globalSearch(L.query, seq).catch(() => {}), 320);
  }

  /* ───────── création ───────── */
  const compose = btn => {
    const r = btn.getBoundingClientRect();
    M.ui.menu([
      { icon: "user", label: "Nouvelle discussion", onclick: () => M.panels.newChat() },
      { icon: "users", label: "Nouveau groupe", onclick: () => M.panels.createSpace("group") },
      { icon: "channel", label: "Nouvelle chaîne", onclick: () => M.panels.createSpace("channel") }
    ], { x: r.right, y: r.top - 150, align: "right" });
  };

  L.init = () => {
    M.$("#btnMenu").addEventListener("click", () => M.panels.drawer(true));
    const q = M.$("#q");
    q.addEventListener("input", () => setQuery(q.value));
    q.addEventListener("keydown", e => { if (e.key === "Escape") { clearSearch(); q.blur(); } });
    M.$("#qClear").addEventListener("click", () => { clearSearch(); q.focus(); });
    M.$("#fab").addEventListener("click", e => compose(e.currentTarget));
    M.on("chats", () => { if (L.query) setQuery(M.$("#q").value); else draw(); });
    M.on("prefs", () => { if (!L.query) draw(); });
    M.on("open", () => { if (!L.query) draw(); });
    M.on("folders", () => { L.fsig = ""; L.sig = ""; if (!L.query) draw(); });
    M.on("net", drawNet); M.on("outbox", drawNet);
    drawNet();
    M.on("presence", () => { if (!L.query) draw(); });
    M.on("typing", () => { if (!L.query) draw(); });
    draw();
  };
})();
