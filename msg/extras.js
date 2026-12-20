/* Sociax Messenger : portefeuille UX, cadeaux, dossiers, paramètres, invitations et gestion de groupe. */
(() => {
  "use strict";
  const M = window.MSG, h = M.h, $ = s => M.$(s), P = M.panels;
  const fail = e => M.ui.toast(e?.message || "Une erreur est survenue.");
  const sec = t => h("div", { class: "sec" }, t);
  const btnItem = (icon, label, fn) => h("button", { type: "button", class: "d-item", onclick: fn }, M.ic(icon, 22), h("span", {}, label));
  const seg = (opts, cur, on) => {
    const box = h("div", { class: "seg" });
    opts.forEach(([v, l]) => {
      const b = h("button", { type: "button", class: "seg-b" + (String(cur) === String(v) ? " on" : "") }, l);
      b.addEventListener("click", () => { [...box.children].forEach(x => x.classList.remove("on")); b.classList.add("on"); on(v); });
      box.append(b);
    });
    return box;
  };

  /* ───────── portefeuille UX ───────── */
  async function checkout(pack, btn) {
    btn.disabled = true;
    try {
      const r = await M.db.functions.invoke("ux-checkout", { body: { pack_id: pack.id } });
      if (r.error) {
        let msg = r.error.message;
        try { msg = (await r.error.context.json()).error || msg; } catch (e) { /* message générique */ }
        throw new Error(msg);
      }
      if (!r.data || !r.data.url) throw new Error("Paiement indisponible.");
      location.href = r.data.url;
    } catch (e) { fail(e); btn.disabled = false; }
  }
  P.wallet = () => P.open("Portefeuille UX", async body => {
    body.append(P.empty("clock", "Chargement…"));
    let bal = 0, packs = [], hist = [];
    try {
      const [b, pk, lg] = await Promise.all([M.balance(), M.db.from("ux_packs").select("id,name,ux,price_cents,badge").order("sort"), M.db.from("ux_ledger").select("delta,kind,note,created_at").order("created_at", { ascending: false }).limit(30)]);
      bal = b; packs = pk.data || []; hist = lg.data || [];
    } catch (e) { body.replaceChildren(P.empty("info", "Portefeuille indisponible.", e.message)); return; }
    const labels = { purchase: "Achat", gift_sent: "Cadeau envoyé", refund: "Remboursement", admin: "Ajustement", bonus: "Bonus" };
    body.replaceChildren(
      h("div", { class: "wallet-card" }, h("small", {}, "Ton solde"), h("b", {}, bal.toLocaleString("fr-FR") + " UX"), h("span", {}, "Les UX servent à offrir des cadeaux à tes contacts.")),
      sec("Acheter des UX"),
      // Dans les applications Android et iPhone, les boutiques imposent leur propre paiement pour la monnaie virtuelle :
      // l'achat se fait donc sur le site (voir APPLICATION.md).
      ...(window.Platform && Platform.native ? [h("p", { class: "fine" }, "L'achat de UX se fait sur le site web de Sociax. Ton solde se met à jour ici automatiquement.")] : [
      h("div", { class: "packs" }, packs.map(p => {
        const b = h("button", { type: "button", class: "pack" }, p.badge ? h("i", {}, p.badge) : null, h("b", {}, p.name), h("span", {}, M.eur(p.price_cents)));
        b.addEventListener("click", () => checkout(p, b));
        return b;
      })),
      h("p", { class: "fine" }, "Paiement sécurisé chez notre prestataire : tes données de carte ne passent jamais par Sociax. Achats réservés aux adultes.")]),
      sec("Historique"),
      ...(hist.length ? hist.map(x => h("div", { class: "hist" }, h("div", {}, h("b", {}, labels[x.kind] || x.kind), h("small", {}, (x.note ? x.note + " · " : "") + M.t.list(x.created_at))), h("span", { class: x.delta > 0 ? "plus" : "minus" }, (x.delta > 0 ? "+" : "") + x.delta))) : [P.empty("wallet", "Aucun mouvement pour le moment.")]));
  });

  /* ───────── cadeaux ───────── */
  P.gifts = async chat => {
    await M.loadGifts();
    let bal = 0, pick = null;
    try { bal = await M.balance(); } catch (e) { /* solde inconnu */ }
    const note = h("input", { class: "input", maxlength: "120", placeholder: "Petit mot (facultatif)" });
    const grid = h("div", { class: "gift-grid" });
    const draw = () => grid.replaceChildren(...[...M.gifts.values()].map(g => {
      const b = h("button", { type: "button", class: "gift-opt" + (pick === g.id ? " on" : "") }, h("span", { class: "ge" }, g.emoji), h("b", {}, g.name), h("small", {}, g.price_ux + " UX"));
      b.addEventListener("click", () => { pick = g.id; draw(); });
      return b;
    }));
    draw();
    const dlg = M.ui.modal({
      title: "Offrir un cadeau à " + chat.title,
      body: [h("div", { class: "gift-bal" }, h("span", {}, "Solde : " + bal.toLocaleString("fr-FR") + " UX"), h("button", { type: "button", class: "btn link", onclick: () => { dlg.close(); P.wallet(); } }, "Acheter des UX")), grid, note],
      actions: [{ label: "Annuler" }, { label: "Offrir", primary: true, onclick: async close => {
        if (!pick) { M.ui.toast("Choisis un cadeau."); return false; }
        if (M.gifts.get(pick).price_ux > bal) { M.ui.toast("Solde UX insuffisant."); return false; }
        const r = await M.db.rpc("sx_send_gift", { p_gift: pick, p_to: chat.peerId, p_note: note.value });
        if (r.error) throw r.error;
        close(); chat.rel = "accepted";
        await M.refreshChats();
        const fresh = M.chats.get(chat.key); if (fresh && fresh.convId) chat.convId = fresh.convId;
        M.ui.toast("Cadeau envoyé 🎁"); M.thread.refresh();
      } }]
    });
  };

  /* ───────── dossiers ───────── */
  P.folderEditor = f => {
    const name = h("input", { class: "input", maxlength: "24", placeholder: "Nom du dossier", value: f ? f.name : "" });
    const chosen = new Set(f ? f.chat_keys : []);
    const list = h("div", { class: "pick-list" });
    [...M.chats.values()].filter(c => c.type !== "community").forEach(c => {
      const cb = h("input", { type: "checkbox" });
      cb.checked = chosen.has(c.key);
      cb.addEventListener("change", () => { if (cb.checked) chosen.add(c.key); else chosen.delete(c.key); });
      list.append(h("label", { class: "row pick" }, M.avatar(c, 36), h("div", { class: "row-main" }, h("b", {}, c.title)), cb));
    });
    M.ui.modal({
      title: f ? "Modifier le dossier" : "Nouveau dossier", body: [name, list],
      actions: [{ label: "Annuler" }, { label: "Enregistrer", primary: true, onclick: async close => {
        if (!name.value.trim()) { M.ui.toast("Donne un nom au dossier."); return false; }
        await M.saveFolder({ id: f && f.id, name: name.value, chat_keys: [...chosen] });
        close();
      } }]
    });
  };

  /* ───────── paramètres ───────── */
  P.settings = () => P.open("Paramètres", async body => {
    const look = M.look.get();
    let lastSeen = "contacts";
    if (M.V3) { const r = await M.db.from("profiles").select("last_seen_privacy").eq("id", M.me).maybeSingle(); lastSeen = (r.data && r.data.last_seen_privacy) || "contacts"; }
    const blocked = h("div", {});
    if (M.V3) M.db.from("contacts").select("id,requester_id,addressee_id").eq("status", "blocked").eq("blocked_by", M.me).then(async r => {
      const rows = r.data || [], ids = rows.map(c => c.requester_id === M.me ? c.addressee_id : c.requester_id);
      await M.loadPeople(ids);
      blocked.replaceChildren(...ids.map(id => h("div", { class: "hist" }, h("b", {}, M.person(id).pseudo), h("button", { type: "button", class: "btn link", onclick: async e => {
        e.currentTarget.disabled = true;
        const x = await M.db.rpc("sx_block", { p_user: id, p_block: false });
        if (x.error) { fail(x.error); e.currentTarget.disabled = false; return; }
        e.currentTarget.closest(".hist").remove(); M.refreshChats();
      } }, "Débloquer"))));
      if (!ids.length) blocked.append(h("p", { class: "fine" }, "Aucun membre bloqué."));
    });
    const link = (icon, label, href) => h("a", { class: "d-item", href }, M.ic(icon, 22), h("span", {}, label));
    body.replaceChildren(...[
      sec("Apparence"),
      h("div", { class: "set-row" }, h("span", {}, "Thème"), seg([["dark", "Nuit"], ["light", "Jour"]], M.theme.get(), v => M.theme.set(v))),
      h("div", { class: "set-row" }, h("span", {}, "Taille du texte"), seg([[0.9, "A−"], [1, "A"], [1.15, "A+"], [1.3, "A++"]], look.size, v => M.look.set("size", Number(v)))),
      h("div", { class: "set-row" }, h("span", {}, "Fond"), seg([["pattern", "Motif"], ["gradient", "Dégradé"], ["plain", "Uni"]], look.wall, v => M.look.set("wall", v))),
      h("div", { class: "set-row" }, h("span", {}, "Couleur"), h("div", { class: "swatches" }, M.ACCENTS.map(k => {
        const b = h("button", { type: "button", class: "sw sw-" + k + (look.accent === k ? " on" : ""), "aria-label": k });
        b.addEventListener("click", () => { M.look.set("accent", k); [...b.parentNode.children].forEach(x => x.classList.remove("on")); b.classList.add("on"); });
        return b;
      }))),
      sec("Confidentialité"),
      M.V3 ? h("div", { class: "set-row" }, h("span", {}, "Dernière connexion visible par"), seg([["everyone", "Tous"], ["contacts", "Contacts"], ["nobody", "Personne"]], lastSeen, async v => { const r = await M.db.rpc("sx_set_privacy", { p_last_seen: v }); if (r.error) fail(r.error); })) : null,
      M.V3 ? h("div", { class: "sec sub" }, "Membres bloqués") : null,
      M.V3 ? blocked : null,
      sec("Données et stockage"),
      h("div", { class: "set-row" }, h("span", {}, "Économie de données"), seg([["auto", "Auto"], ["on", "Oui"], ["off", "Non"]], M.ls.get("sx_saver", "auto"), v => { M.ls.set("sx_saver", v); M.ui.toast("Appliqué aux prochaines photos."); })),
      btnItem("trash", "Vider le cache de cet appareil", () => { M.cache.clear(); M.ui.toast("Cache vidé."); }),
      sec("Compte"),
      btnItem("globe", "Traduction automatique", () => P.translation()),
      link("user", "Mon profil", "profile.html"),
      link("sliders", "Réglages du compte et notifications", "settings.html")
    ].filter(Boolean));
  });

  /* ───────── invitations, groupes ───────── */
  P.joinInvite = async code => {
    const r = await M.db.rpc("sx_invite_preview", { p_code: code });
    const s = r.data && r.data[0];
    if (!s) { M.ui.toast("Ce lien n’est plus valide."); return; }
    M.ui.modal({
      title: "Rejoindre « " + s.name + " » ?", body: h("p", { class: "modal-text" }, s.description || "Invitation à rejoindre " + (s.kind === "channel" ? "une chaîne." : "un groupe.")),
      actions: [{ label: "Annuler" }, { label: "Rejoindre", primary: true, onclick: async close => {
        const j = await M.db.rpc("sx_join_by_code", { p_code: code });
        if (j.error) throw j.error;
        close(); M.temp.delete("space:" + j.data); await M.refreshChats(); M.openChat("space:" + j.data);
      } }]
    });
  };

  const baseInfo = P.info;
  P.info = async chat => {
    await baseInfo(chat);
    const body = $("#info .i-body");
    if (!body || !M.V3) return;
    if (chat.type === "dm") {
      await M.loadGifts();
      const g = await M.db.rpc("sx_gifts_of", { p_user: chat.peerId });
      if (g.data && g.data.length) body.append(h("div", { class: "i-sec" }, sec("Cadeaux reçus (" + g.data.length + ")"), h("div", { class: "gift-strip" }, g.data.map(x => { const d = M.gifts.get(x.gift_id); return h("span", { title: d ? d.name : "" }, d ? d.emoji : "🎁"); }))));
      const blocked = chat.rel === "blocked";
      body.append(h("div", { class: "i-sec" }, h("button", { type: "button", class: "btn wide " + (blocked ? "primary" : "danger"), onclick: async () => {
        if (!blocked && !(await M.ui.confirm({ title: "Bloquer ce membre ?", text: chat.title + " ne pourra plus t’écrire ni t’appeler.", ok: "Bloquer", danger: true }))) return;
        const r = await M.db.rpc("sx_block", { p_user: chat.peerId, p_block: !blocked });
        if (r.error) { fail(r.error); return; }
        M.temp.delete(chat.key); await M.refreshChats(); P.closeInfo(); M.closeChat();
        M.ui.toast(blocked ? "Membre débloqué" : "Membre bloqué");
      } }, blocked ? "Débloquer" : "Bloquer ce membre")));
    }
    if (chat.owner && (chat.type === "group" || chat.type === "channel")) {
      const tools = h("div", { class: "i-sec" }, sec("Gestion"),
        btnItem("edit", "Modifier le nom et la description", () => editSpace(chat)),
        btnItem("link", "Lien d’invitation", () => inviteLink(chat)),
        btnItem("users", "Gérer les membres", () => manageMembers(chat)));
      body.append(tools);
    }
  };

  function editSpace(chat) {
    const name = h("input", { class: "input", maxlength: "60", value: chat.title });
    const desc = h("textarea", { class: "input", maxlength: "200", rows: "3", placeholder: "Description" }, chat.description || "");
    M.ui.modal({ title: "Modifier", body: [name, desc], actions: [{ label: "Annuler" }, { label: "Enregistrer", primary: true, onclick: async close => {
      const r = await M.db.rpc("sx_space_update", { p_space: chat.id, p_name: name.value, p_desc: desc.value });
      if (r.error) throw r.error;
      close(); await M.refreshChats(); M.thread.redrawHead(); P.info(M.chats.get(chat.key) || chat);
    } }] });
  }
  async function inviteLink(chat) {
    const r = await M.db.rpc("sx_invite_create", { p_space: chat.id });
    if (r.error) { fail(r.error); return; }
    const url = new URL("app.html#join:" + r.data, location.href).href;
    const field = h("input", { class: "input", readonly: true, value: url });
    M.ui.modal({
      title: "Lien d’invitation", body: [h("p", { class: "modal-text" }, "Toute personne autorisée qui ouvre ce lien peut rejoindre. Créer un nouveau lien annule l’ancien."), field],
      actions: [{ label: "Fermer" }, { label: "Copier", primary: true, onclick: async () => { try { await navigator.clipboard.writeText(url); M.ui.toast("Lien copié"); } catch (e) { field.select(); M.ui.toast("Sélectionné : copie-le à la main."); } return false; } }]
    });
  }
  async function manageMembers(chat) {
    const r = await M.db.from("space_members").select("user_id").eq("space_id", chat.id).limit(200);
    const ids = (r.data || []).map(x => x.user_id);
    await M.loadPeople(ids);
    const list = h("div", { class: "pick-list" });
    ids.forEach(id => list.append(h("div", { class: "hist" }, h("b", {}, M.person(id).pseudo), h("button", { type: "button", class: "btn link danger", onclick: async e => {
      const b = e.currentTarget; b.disabled = true;
      const x = await M.db.rpc("sx_space_kick", { p_space: chat.id, p_user: id });
      if (x.error) { fail(x.error); b.disabled = false; return; }
      b.closest(".hist").remove();
    } }, "Retirer"))));
    if (!ids.length) list.append(h("p", { class: "fine" }, "Aucun membre pour le moment."));
    M.ui.modal({ title: "Membres (" + ids.length + ")", body: list, actions: [{ label: "Fermer" }] });
  }
})();
