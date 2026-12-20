/* Sociax Messenger : menu latéral, contacts, invitations, appels, création et panneau d'informations. */
(() => {
  "use strict";
  const M = window.MSG, h = M.h, $ = s => M.$(s);
  const P = M.panels = {};
  const fail = e => M.ui.toast(e?.message || "Une erreur est survenue.");
  const personAv = (id, size = 46) => { const p = M.person(id); return M.avatar({ title: p.pseudo, seed: id, url: p.avatar_url, emoji: p.avatar }, size); };
  const empty = (icon, text, sub) => h("div", { class: "side-empty" }, M.ic(icon, 40), h("p", {}, text), sub ? h("small", {}, sub) : null);
  const rowEl = (av, title, sub, onclick, right) => {
    const el = h("div", { class: "row", role: "button", tabindex: "0" }, av, h("div", { class: "row-main" }, h("div", { class: "row-top" }, h("span", { class: "row-title" }, h("b", {}, title))), h("div", { class: "row-bot" }, h("span", { class: "row-prev" }, sub))), right || null);
    el.addEventListener("click", onclick);
    el.addEventListener("keydown", e => { if (e.key === "Enter") onclick(); });
    return el;
  };
  const personRow = (id, title, sub, onclick, right) => rowEl(personAv(id), title, sub, onclick, right);

  /* ───────── panneau qui glisse par-dessus la liste ───────── */
  let current = null;
  function openPanel(title, build) {
    current?.kill();
    const body = h("div", { class: "p-body" });
    const el = h("div", { class: "panel", role: "dialog", "aria-label": title }, h("header", { class: "p-head" }, M.ibtn("back", "Retour", () => close()), h("h2", {}, title)), body);
    $("#side").append(el);
    requestAnimationFrame(() => el.classList.add("in"));
    const off = M.esc.push(() => close());
    const kill = () => { off(); el.remove(); if (current && current.el === el) current = null; };
    function close() { off(); el.classList.remove("in"); setTimeout(() => el.remove(), 180); if (current && current.el === el) current = null; }
    current = { el, kill, close };
    build(body, close);
    return current;
  }

  /* ───────── menu latéral ───────── */
  P.drawer = open => {
    $(".drawer-ov")?.remove();
    if (!open) return;
    const me = M.person(M.me);
    let off;
    const close = () => { off?.(); ov.classList.remove("in"); setTimeout(() => ov.remove(), 180); };
    const item = (icon, label, fn, right) => h("button", { type: "button", class: "d-item", onclick: () => { if (fn) { close(); fn(); } } }, M.ic(icon, 24), h("span", {}, label), right || null);
    const sw = h("span", { class: "switch" + (M.theme.get() === "dark" ? " on" : "") }, h("i"));
    const themeItem = h("button", { type: "button", class: "d-item", onclick: () => { M.theme.toggle(); sw.classList.toggle("on", M.theme.get() === "dark"); } }, M.ic("moon", 24), h("span", {}, "Mode nuit"), sw);
    const go = href => () => { location.href = href; };
    const list = h("nav", { class: "d-list" },
      item("user", "Mon profil", go("profile.html")),
      item("users", "Nouveau groupe", () => P.createSpace("group")),
      item("channel", "Nouvelle chaîne", () => P.createSpace("channel")),
      item("mail", "Contacts", () => P.newChat("Contacts")),
      item("phone", "Appels", () => P.calls()),
      M.V2 ? item("bookmark", "Messages enregistrés", () => M.openChat("saved")) : null,
      M.V3 ? item("wallet", "Portefeuille UX", () => P.wallet()) : null,
      item("globe", "Traduction automatique", () => P.translation()),
      h("div", { class: "d-sep" }),
      item("news", "Fil d’actualité", go("index.html")),
      item("compass", "Découvrir des membres", go("members.html")),
      item("sliders", "Paramètres", () => P.settings()),
      h("div", { class: "d-admin" }),
      h("div", { class: "d-sep" }),
      themeItem);
    const aside = h("aside", { class: "drawer" },
      h("div", { class: "d-head" },
        M.avatar({ title: M.meName, seed: M.me, url: me.avatar_url, emoji: me.avatar }, 64),
        h("button", { type: "button", class: "ibtn d-theme", "aria-label": "Changer de thème", onclick: () => { M.theme.toggle(); sw.classList.toggle("on", M.theme.get() === "dark"); } }, M.ic(M.theme.get() === "dark" ? "sun" : "moon", 22)),
        h("b", {}, M.meName), h("small", {}, me.status_text || "@" + M.meName)),
      list,
      h("div", { class: "d-foot" }, "Sociax Messenger"));
    const ov = h("div", { class: "drawer-ov", onclick: e => { if (e.target === ov) close(); } }, aside);
    $("#layer").append(ov);
    requestAnimationFrame(() => ov.classList.add("in"));
    off = M.esc.push(close);
    if (M.isAdmin === undefined) M.db.rpc("hc_is_admin").then(r => { M.isAdmin = !r.error && r.data === true; fillAdmin(); }); else fillAdmin();
    function fillAdmin() { const slot = list.querySelector(".d-admin"); if (slot && M.isAdmin) slot.replaceWith(item("shield", "Administration", go("admin.html"))); }
  };

  /* ───────── langue de traduction (fonction existante de Sociax) ───────── */
  P.translation = () => {
    const box = h("div", { class: "tr-pick" });
    M.ui.modal({ title: "Traduction automatique", body: [h("p", { class: "modal-text" }, "Les messages que tu reçois sont traduits dans la langue choisie ; tu peux toujours revoir l’original d’un clic."), box], actions: [{ label: "Fermer" }] });
    window.SX?.languagePicker?.(box);
  };

  /* ───────── contacts / nouvelle discussion ───────── */
  P.newChat = (title = "Nouvelle discussion") => openPanel(title, (body, close) => {
    const q = h("input", { class: "input", type: "search", placeholder: "Pseudo exact d’un membre", autocomplete: "off", "aria-label": "Pseudo" });
    const res = h("div", { class: "pick-list" }), list = h("div", { class: "pick-list" });
    const mine = [...M.chats.values()].filter(c => c.type === "dm" && c.rel === "accepted").sort((a, b) => a.title.localeCompare(b.title, "fr"));
    list.append(h("div", { class: "sec" }, mine.length ? "Mes contacts" : "Contacts"));
    mine.forEach(c => list.append(personRow(c.peerId, c.title, M.online.has(c.peerId) ? "en ligne" : "contact", () => { close(); M.openChat(c.key); })));
    if (!mine.length) list.append(empty("user", "Aucun contact pour l’instant.", "Cherche un pseudo exact pour envoyer une invitation."));
    list.append(h("button", { type: "button", class: "btn link wide", onclick: () => { location.href = "members.html"; } }, M.ic("compass", 20), "Découvrir des membres"));
    const form = h("form", { class: "p-search", onsubmit: async e => {
      e.preventDefault();
      const v = q.value.trim(); if (!v) { res.replaceChildren(); return; }
      const r = await M.db.rpc("fv_find_user", { p_pseudo: v });
      if (r.error) { fail(r.error); return; }
      const us = (r.data || []).filter(u => u.id !== M.me);
      await M.loadPeople(us.map(u => u.id));
      res.replaceChildren(h("div", { class: "sec" }, "Résultats"), ...(us.length ? us.map(u => personRow(u.id, u.pseudo, "Voir et inviter", () => { close(); M.openChat("dm:" + u.id); })) : [h("div", { class: "t-note" }, "Aucun membre avec ce pseudo exact.")]));
    } }, q);
    body.append(form, res, list);
    q.focus();
  });

  /* ───────── invitations ───────── */
  P.invites = () => openPanel("Invitations", (body, close) => {
    const draw = () => {
      if (!M.invites.length) { body.replaceChildren(empty("mail", "Aucune invitation en attente.")); return; }
      body.replaceChildren(...M.invites.map(c => {
        const id = c.requester_id, p = M.person(id);
        const act = (label, key, cls) => h("button", { type: "button", class: "btn " + cls, onclick: async e => {
          e.currentTarget.disabled = true;
          const r = await M.db.rpc("fv_respond", { p_id: c.id, p_action: key });
          if (r.error) { fail(r.error); e.currentTarget.disabled = false; return; }
          await M.refreshChats(); draw();
          M.ui.toast(key === "accept" ? "Invitation acceptée" : key === "block" ? "Membre bloqué" : "Invitation refusée");
          if (key === "accept") { close(); M.openChat("dm:" + id); }
        } }, label);
        return h("div", { class: "card" }, h("div", { class: "card-top" }, personAv(id, 46), h("div", {}, h("b", {}, p.pseudo), h("p", {}, c.message || "Veut discuter avec toi."))),
          h("div", { class: "gate-row" }, act("Accepter", "accept", "primary"), act("Refuser", "decline", ""), act("Bloquer", "block", "danger")));
      }));
    };
    M.loadPeople(M.invites.map(c => c.requester_id)).then(draw);
    draw();
  });

  /* ───────── appels ───────── */
  P.calls = () => openPanel("Appels", async body => {
    body.append(empty("clock", "Chargement…"));
    const [pR, hR] = await Promise.all([
      M.db.from("profiles").select("calls_audio,calls_video").eq("id", M.me).maybeSingle(),
      M.db.from("calls").select("caller_id,callee_id,video,status,created_at").order("created_at", { ascending: false }).limit(50)
    ]);
    const prof = pR.data || {}, hist = hR.data || [];
    await M.loadPeople(hist.map(c => c.caller_id === M.me ? c.callee_id : c.caller_id));
    const toggle = (label, col, sub) => {
      const sw = h("span", { class: "switch" + (prof[col] ? " on" : "") }, h("i"));
      const el = h("button", { type: "button", class: "d-item set", onclick: async () => {
        const next = !prof[col];
        const r = await M.db.from("profiles").update({ [col]: next }).eq("id", M.me);
        if (r.error) { fail(r.error); return; }
        prof[col] = next; sw.classList.toggle("on", next);
      } }, h("div", { class: "set-t" }, h("span", {}, label), h("small", {}, sub)), sw);
      return el;
    };
    const label = { ringing: "sans réponse", accepted: "en cours", declined: "refusé", ended: "terminé", missed: "manqué" };
    const rows = hist.map(c => {
      const o = c.caller_id === M.me ? c.callee_id : c.caller_id, out = c.caller_id === M.me;
      const bad = c.status === "missed" || c.status === "declined" || c.status === "ringing";
      const back = window.SX.call ? M.ibtn(c.video ? "video" : "phone", "Rappeler", e => { e.stopPropagation(); SX.call(o, M.person(o).pseudo, c.video); }, "accent") : null;
      return personRow(o, M.person(o).pseudo, h("span", { class: bad && !out ? "bad" : "" }, (out ? "↗ " : "↙ ") + (c.video ? "Vidéo" : "Vocal") + " · " + label[c.status] + " · " + M.t.list(c.created_at)), () => { M.openChat("dm:" + o); }, back);
    });
    body.replaceChildren(
      h("div", { class: "sec" }, "J’accepte les appels"),
      toggle("Appels vocaux", "calls_audio", "Les deux personnes doivent l’activer."),
      toggle("Appels vidéo", "calls_video", "Réservés aux 18 ans et plus."),
      h("div", { class: "sec" }, "Historique"),
      ...(rows.length ? rows : [empty("phone", "Aucun appel pour le moment.")]));
  });

  /* ───────── création de groupe, chaîne ou communauté ───────── */
  const KIND = { group: ["Nouveau groupe", "Nom du groupe", "users"], channel: ["Nouvelle chaîne", "Nom de la chaîne", "channel"], community: ["Nouvelle communauté", "Nom de la communauté", "users"] };
  P.createSpace = (kind, parentId = null) => {
    const [title, ph] = KIND[kind];
    const name = h("input", { class: "input", maxlength: "60", placeholder: ph, "aria-label": ph, required: true });
    const desc = h("textarea", { class: "input", maxlength: "200", rows: "3", placeholder: "Description (facultative)", "aria-label": "Description" });
    M.ui.modal({
      title, body: [h("div", { class: "create-av" }, M.avatar({ title: "?", seed: "new" }, 72)), name, desc],
      actions: [{ label: "Annuler" }, { label: "Créer", primary: true, onclick: async close => {
        const n = name.value.trim();
        if (n.length < 2) { M.ui.toast("Le nom doit faire au moins 2 caractères."); return false; }
        const row = { kind, name: n, description: desc.value.trim(), owner_id: M.me };
        if (parentId) row.parent_id = parentId;
        const r = await M.db.from("spaces").insert(row).select().single();
        if (r.error) throw r.error;
        close(); await M.refreshChats(); M.openChat("space:" + r.data.id);
      } }]
    });
  };

  /* ───────── panneau d'informations (colonne de droite) ───────── */
  let infoOff = null;
  P.closeInfo = () => { $("#info").hidden = true; document.body.classList.remove("info-open"); infoOff?.(); infoOff = null; };
  const kv = (label, value) => value ? h("div", { class: "kv" }, h("small", {}, label), h("span", {}, value)) : document.createDocumentFragment();
  const switchRow = (label, on, fn) => {
    const sw = h("span", { class: "switch" + (on ? " on" : "") }, h("i"));
    return h("button", { type: "button", class: "d-item set", onclick: async () => { on = !on; sw.classList.toggle("on", on); await fn(on); } }, h("div", { class: "set-t" }, h("span", {}, label)), sw);
  };

  P.info = async chat => {
    const aside = $("#info");
    aside.hidden = false; document.body.classList.add("info-open");
    infoOff ||= M.esc.push(P.closeInfo);
    const body = h("div", { class: "i-body" });
    aside.replaceChildren(h("header", { class: "i-head" }, M.ibtn("close", "Fermer", P.closeInfo), h("h2", {}, chat.type === "dm" ? "Profil" : chat.type === "channel" ? "Chaîne" : chat.type === "group" || chat.type === "community" ? "Informations" : "Informations")), body);
    const p = chat.type === "dm" ? M.person(chat.peerId) : null;
    const hero = h("div", { class: "i-hero" }, M.avatar(chat.type === "dm" ? { ...chat, title: chat.title, url: p.avatar_url, emoji: p.avatar } : chat, 96), h("b", {}, chat.title));
    const sub = h("small", {}, "");
    hero.append(sub); body.append(hero);
    const kvs = h("div", { class: "kvs" }); body.append(kvs);

    if (chat.type === "dm") {
      sub.textContent = chat.rel !== "accepted" ? "pas encore en contact" : M.online.has(chat.peerId) ? "en ligne" : "";
      if (chat.rel === "accepted") M.lastSeen(chat.peerId).then(v => { if (!M.online.has(chat.peerId) && v) sub.textContent = M.t.seen(v); });
      kvs.append(kv("Nom d’utilisateur", "@" + chat.title), kv("Statut", p.status_text), kv("À propos", p.bio));
      const acts = h("div", { class: "i-acts" });
      if (chat.rel === "accepted" && window.SX.call) {
        acts.append(h("button", { type: "button", class: "i-act", onclick: () => SX.call(chat.peerId, chat.title, false) }, M.ic("phone", 22), h("span", {}, "Appel")),
          h("button", { type: "button", class: "i-act", onclick: () => SX.call(chat.peerId, chat.title, true) }, M.ic("video", 22), h("span", {}, "Vidéo")));
      }
      acts.append(h("a", { class: "i-act", href: "profile.html?user=" + encodeURIComponent(chat.peerId) }, M.ic("user", 22), h("span", {}, "Profil complet")));
      body.append(acts);
    } else if (chat.type === "saved") {
      sub.textContent = "Ton espace personnel";
      kvs.append(kv("À propos", "Écris-toi des notes, enregistre des liens, des photos et des fichiers. Seul toi peux les voir."));
    } else if (chat.type === "room") {
      sub.textContent = "Salon ouvert à tous les membres";
      kvs.append(kv("À propos", chat.description));
    } else {
      const lab = { group: "Groupe", channel: "Chaîne", community: "Communauté" }[chat.type];
      sub.textContent = lab;
      kvs.append(kv("Description", chat.description), kv("Créé par", "@" + M.person(chat.space?.owner_id).pseudo));
    }

    if (chat.type !== "community") body.append(switchRow("Notifications", !M.pref(chat.key).muted, on => M.setPref(chat.key, { muted: !on })));

    if (["group", "channel", "community"].includes(chat.type)) await spaceSection(chat, body, kvs);
    mediaSection(chat, body);
  };

  async function spaceSection(chat, body, kvs) {
    const joined = M.chats.has(chat.key) || chat.owner;
    if (chat.type === "community") {
      const r = await M.db.from("spaces").select("id,kind,name,description,owner_id,parent_id,created_at").eq("parent_id", chat.id).order("name");
      const box = h("div", { class: "i-sec" }, h("div", { class: "sec" }, "Groupes de la communauté"));
      (r.data || []).forEach(g => box.append(rowEl(M.avatar({ title: g.name, seed: g.id }, 46), g.name, g.description || "Groupe", () => { M.openChat("space:" + g.id); })));
      if (!(r.data || []).length) box.append(h("div", { class: "t-note" }, "Aucun groupe dans cette communauté."));
      if (chat.owner) box.append(h("button", { type: "button", class: "btn link wide", onclick: () => P.createSpace("group", chat.id) }, M.ic("plus", 20), "Nouveau groupe dans la communauté"));
      body.append(box);
    } else if (chat.type === "group" || (chat.type === "channel" && chat.owner)) {
      const r = await M.db.from("space_members").select("user_id").eq("space_id", chat.id).limit(100);
      const ids = (r.data || []).map(x => x.user_id);
      await M.loadPeople([...ids, chat.space.owner_id]);
      const box = h("div", { class: "i-sec" }, h("div", { class: "sec" }, (ids.length + 1) + " membre" + (ids.length ? "s" : "")));
      [chat.space.owner_id, ...ids].forEach((id, i) => box.append(personRow(id, M.person(id).pseudo + (id === M.me ? " (toi)" : ""), i === 0 ? "propriétaire" : "membre", () => { if (id !== M.me) M.openChat("dm:" + id); })));
      body.append(box);
    }
    const acts = h("div", { class: "i-sec" });
    if (!chat.owner && chat.type !== "community") {
      acts.append(h("button", { type: "button", class: "btn wide " + (joined ? "danger" : "primary"), onclick: async e => {
        e.currentTarget.disabled = true;
        const r = joined ? await M.db.from("space_members").delete().eq("space_id", chat.id).eq("user_id", M.me) : await M.db.from("space_members").insert({ space_id: chat.id, user_id: M.me });
        if (r.error) { fail(r.error); e.currentTarget.disabled = false; return; }
        M.temp.delete(chat.key); await M.refreshChats();
        if (joined) { P.closeInfo(); M.closeChat(); } else P.info(M.chats.get(chat.key) || chat);
      } }, joined ? (chat.type === "channel" ? "Se désabonner" : "Quitter le groupe") : (chat.type === "channel" ? "S’abonner" : "Rejoindre le groupe")));
    }
    if (chat.owner) {
      acts.append(h("button", { type: "button", class: "btn wide danger", onclick: async () => {
        if (!(await M.ui.confirm({ title: "Supprimer ?", text: "« " + chat.title + " » et tous ses messages seront supprimés définitivement.", ok: "Supprimer", danger: true }))) return;
        const r = await M.db.from("spaces").delete().eq("id", chat.id);
        if (r.error) { fail(r.error); return; }
        P.closeInfo(); M.closeChat(); M.temp.delete(chat.key); await M.refreshChats(); M.ui.toast("Supprimé");
      } }, "Supprimer définitivement"));
    }
    body.append(acts);
  }

  function mediaSection(chat, body) {
    if (M.thread.chat?.key !== chat.key) return;
    const files = M.thread.msgs.filter(m => m.file);
    const imgs = files.filter(m => M.fileKind(m.file.type) === "image").slice(-30).reverse();
    const docs = files.filter(m => M.fileKind(m.file.type) === "file").slice(-20).reverse();
    if (imgs.length) {
      const g = h("div", { class: "i-grid" });
      imgs.forEach(m => { const i = h("img", { alt: "", loading: "lazy" }); M.fileUrl(m.file).then(u => { i.src = u; }).catch(() => {}); const b = h("button", { type: "button", "aria-label": m.file.name, onclick: async () => { try { M.ui.lightbox(await M.fileUrl(m.file), m.file.name); } catch (e) { fail(e); } } }, i); g.append(b); });
      body.append(h("div", { class: "i-sec" }, h("div", { class: "sec" }, "Photos (" + imgs.length + ")"), g));
    }
    if (docs.length) {
      const l = h("div", { class: "i-sec" }, h("div", { class: "sec" }, "Fichiers"));
      docs.forEach(m => l.append(h("button", { type: "button", class: "d-item", onclick: async () => { try { const a = h("a", { href: await M.fileUrl(m.file, true), rel: "noopener", target: "_blank" }); document.body.append(a); a.click(); a.remove(); } catch (e) { fail(e); } } }, M.ic("file", 22), h("span", {}, m.file.name))));
      body.append(l);
    }
  }

  P.open = openPanel; P.rowEl = rowEl; P.switchRow = switchRow; P.empty = empty; P.personAv = personAv;
  M.on("open", chat => { if (!$("#info").hidden) { if (chat) P.info(chat); else P.closeInfo(); } });
})();
