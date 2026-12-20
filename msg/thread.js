/* Sociax Messenger : panneau de conversation. */
(() => {
  "use strict";
  const M = window.MSG, h = M.h, $ = s => M.$(s);
  const T = M.thread = { chat: null, msgs: [], more: false, pins: [], reply: null, edit: null, rows: new Map(), token: 0, newCount: 0, unreadFrom: null, pinIdx: 0, seen: null, count: null };
  M.activeKey = null;

  const EMOJI = "😀 😃 😄 😁 😆 😅 😂 🤣 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 🤔 🤨 😐 😑 😶 🙄 😏 😮 😲 😳 🥺 😢 😭 😤 😡 🤯 😱 😴 🤗 🤭 🤫 😎 🤓 🥳 😬 🙃 👍 👎 👏 🙌 🙏 🤝 💪 👌 ✌️ 🤞 👋 ❤️ 🧡 💛 💚 💙 💜 🖤 💔 💯 🔥 ✨ ⭐ 🎉 🎁 🎶 ☕ 🍕 🍔 🍺 ⚽ 🚀 🌍 🌹 🐶 🐱 ✅ ❌ ⚠️ 👀 💬 📷 📎 📞".split(" ");
  const prevText = m => !m ? "Message" : m.file && (!m.text || m.text === M.placeholder(m.file)) ? M.placeholder(m.file) : m.text || "";
  const visibleText = m => m.file && m.text === M.placeholder(m.file) ? "" : m.text;
  const ADMIN_MIN = 5 * 60e3;
  const atBottom = () => { const s = $("#scroll"); return s.scrollHeight - s.scrollTop - s.clientHeight < 140; };
  const toBottom = () => { const s = $("#scroll"); s.scrollTop = s.scrollHeight; };
  const isChannel = () => T.chat?.type === "channel";
  const joined = () => !!T.chat && (M.chats.has(T.chat.key) || T.chat.owner);
  const fail = e => M.ui.toast(e?.message || "Une erreur est survenue.");

  /* ───────── ouverture / fermeture ───────── */
  M.openChat = async key => {
    if (!key) return M.closeChat();
    if (T.chat && T.chat.key === key) { document.body.classList.add("has-chat"); T.ta?.focus(); return; }
    const chat = await M.resolveChat(key).catch(() => null);
    if (!chat) { M.ui.toast("Discussion introuvable."); if (location.hash) history.replaceState(null, "", location.pathname + location.search); return; }
    leave();
    T.chat = chat; M.activeKey = key; T.token++;
    Object.assign(T, { msgs: [], more: false, pins: [], reply: null, edit: null, newCount: 0, unreadFrom: null, pinIdx: 0, seen: null, count: null, loadingMore: false });
    T.rows.clear(); $("#msgs").replaceChildren();
    $("#empty").hidden = true; $("#thread").hidden = false;
    document.body.classList.add("has-chat");
    if (location.hash !== "#" + key) { history.pushState(null, "", "#" + key); T.pushed = true; }
    closeSearch(); drawHead(); drawFoot(); drawPin();
    M.watchTyping(chat);
    M.emit("open", chat);
    await load();
    if (T.chat === chat && matchMedia("(hover:hover)").matches) T.ta?.focus({ preventScroll: true });
  };

  function leave() {
    if (!T.chat) return;
    if (T.ta) M.draft.set(T.chat.key, T.ta.value);
    stopRec(true);
    document.querySelectorAll("audio").forEach(a => a.pause());
  }
  M.closeChat = () => {
    leave();
    T.chat = null; M.activeKey = null; T.token++;
    M.watchTyping(null);
    $("#thread").hidden = true; $("#empty").hidden = false;
    document.body.classList.remove("has-chat");
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    M.emit("open", null);
  };
  const goBack = () => { if (T.pushed && history.length > 1) { T.pushed = false; history.back(); } else M.closeChat(); };

  /* ───────── chargement ───────── */
  async function load() {
    const chat = T.chat, token = T.token;
    const cached = M.cache.loadMsgs(chat);
    if (cached && cached.length) { T.msgs = cached; render({ bottom: true }); } else $("#msgs").classList.add("loading");
    try {
      const [res, pins] = await Promise.all([M.fetchMessages(chat, { limit: M.slow() ? 25 : 60 }), M.fetchPins(chat)]);
      if (token !== T.token) return;
      T.msgs = res.msgs; T.more = res.more; T.pins = pins;
      T.unreadFrom = firstUnread(chat);
      M.cache.saveMsgs(chat, res.msgs);
    } catch (e) {
      if (token !== T.token) return;
      $("#msgs").classList.remove("loading");
      if (cached && cached.length) { drawPin(); drawFoot(); return; }   // hors ligne : on garde ce qui est enregistré
      $("#msgs").replaceChildren(h("div", { class: "t-note" }, M.net.online ? "Impossible de charger les messages. " + (e.message || "") : "Pas de connexion : ouvre cette discussion une fois en ligne."));
      return;
    }
    $("#msgs").classList.remove("loading");
    drawPin(); drawFoot();   // avant le rendu : ces barres changent la hauteur disponible
    render({ bottom: !T.unreadFrom });
    T.anchorUnread = !!T.unreadFrom;
    if (T.anchorUnread) { T.pinBottom = false; settle(); }
    if (chat.unread && atBottom()) M.markRead(chat);
    else if (chat.unread && !T.unreadFrom) M.markRead(chat);
    loadMeta();
  }

  // Centre un élément dans la zone de messages sans faire défiler la page entière (scrollIntoView le ferait)
  function centerEl(el, smooth = false) {
    const s = $("#scroll"), r = el.getBoundingClientRect(), sr = s.getBoundingClientRect();
    s.scrollTo({ top: Math.max(0, s.scrollTop + (r.top - sr.top) - (s.clientHeight - r.height) / 2), behavior: smooth ? "smooth" : "auto" });
  }
  // Garde la position voulue quand le contenu change de hauteur (images qui se chargent)
  function settle() {
    if (T.anchorUnread) { const el = T.rows.get("unread")?.el; if (el) centerEl(el); }
    else if (T.pinBottom) toBottom();
  }

  function firstUnread(chat) {
    if (!chat.unread) return null;
    const readAt = M.pref(chat.key).read_at;
    const m = T.msgs.find(x => x.author !== M.me && (chat.type === "dm" ? !x.read : readAt && x.at > readAt));
    return m ? m.id : null;
  }
  async function loadMeta() {
    const chat = T.chat;
    if (chat.type === "dm") M.lastSeen(chat.peerId).then(v => { if (T.chat === chat) { T.seen = v; drawStatus(); } });
    else if (chat.type === "group" || chat.type === "channel") {
      const r = await M.db.from("space_members").select("user_id", { count: "exact", head: true }).eq("space_id", chat.id);
      if (T.chat === chat && r.count != null) { T.count = r.count; drawStatus(); }
    }
  }

  // Met à jour la fenêtre récente (nouveaux messages, modifications, suppressions, lectures)
  T.refresh = async () => {
    const chat = T.chat, token = T.token;
    if (!chat || document.hidden || !M.net.online) return;
    if (T.busy) { T.again = true; return; }
    T.busy = true;
    try {
      const [res, pins] = await Promise.all([M.fetchMessages(chat, { limit: M.slow() ? 30 : 60 }), M.fetchPins(chat)]);
      if (token !== T.token) return;
      const known = new Set(T.msgs.map(m => m.id));
      const keep = res.more ? T.msgs.filter(m => res.msgs.length && m.at < res.msgs[0].at) : [];
      const was = atBottom();
      T.msgs = keep.concat(res.msgs);
      M.cache.saveMsgs(chat, T.msgs);
      if (!res.more && keep.length === 0) T.more = false;
      T.pins = pins;
      const added = res.msgs.filter(m => !known.has(m.id) && m.author !== M.me).length;
      drawPin();
      render({ bottom: was });
      if (added) { if (was && !document.hidden) M.markRead(chat); else { T.newCount += added; drawToBottom(); } }
      else if (chat.type === "dm" && was && T.msgs.some(m => m.author !== M.me && !m.read)) M.markRead(chat);
    } catch (e) { /* le prochain tour réessaiera */ } finally { T.busy = false; if (T.again) { T.again = false; T.refresh(); } }
  };

  async function loadOlder() {
    if (!T.more || T.loadingMore || !T.msgs.length) return false;
    T.loadingMore = true;
    const chat = T.chat, token = T.token, s = $("#scroll");
    try {
      const res = await M.fetchMessages(chat, { before: T.msgs[0].at });
      if (token !== T.token) return false;
      const have = new Set(T.msgs.map(m => m.id));
      T.msgs = res.msgs.filter(m => !have.has(m.id)).concat(T.msgs);
      T.more = res.more;
      const h0 = s.scrollHeight, t0 = s.scrollTop;
      render({});
      s.scrollTop = t0 + (s.scrollHeight - h0);
      return res.msgs.length > 0;
    } catch (e) { return false; } finally { T.loadingMore = false; }
  }

  /* ───────── en-tête ───────── */
  function drawHead() {
    const c = T.chat; T.headRel = c.rel;
    $("#tAv").replaceChildren(M.avatar(c, 42));
    $("#tTitle").textContent = c.title;
    const acts = [];
    if (c.type === "dm" && c.rel === "accepted" && window.SX.call) {
      acts.push(M.ibtn("phone", "Appel vocal", () => SX.call(c.peerId, c.title, false)), M.ibtn("video", "Appel vidéo", () => SX.call(c.peerId, c.title, true)));
    }
    acts.push(M.ibtn("search", "Rechercher dans la discussion", () => openSearch()));
    const more = M.ibtn("more", "Plus", () => moreMenu(more));
    acts.push(more);
    $("#tActions").replaceChildren(...acts);
    drawStatus();
  }
  function moreMenu(btn) {
    const c = T.chat, p = M.pref(c.key);
    M.ui.menuAt(btn, [
      { icon: "info", label: c.type === "dm" ? "Voir le profil" : "Informations", onclick: () => M.panels.info(c) },
      { icon: "search", label: "Rechercher", onclick: () => openSearch() },
      { sep: true },
      { icon: "pin", label: p.pinned ? "Détacher de la liste" : "Épingler dans la liste", onclick: () => M.setPref(c.key, { pinned: !p.pinned }) },
      { icon: p.muted ? "bell" : "bellOff", label: p.muted ? "Activer les notifications" : "Couper les notifications", onclick: () => M.setPref(c.key, { muted: !p.muted }) },
      c.type !== "room" && c.type !== "saved" ? { icon: "archive", label: p.archived ? "Sortir des archives" : "Archiver", onclick: () => { M.setPref(c.key, { archived: !p.archived, pinned: false }); if (!p.archived) goBack(); } } : null
    ]);
  }
  function drawStatus() {
    const c = T.chat; if (!c) return;
    const el = $("#tStatus"); let s = "", cls = "";
    const ty = M.typingNow();
    if (ty.length && c.type !== "saved") { cls = "typing"; s = ty.length === 1 ? (c.type === "dm" ? "écrit…" : M.person(ty[0]).pseudo + " écrit…") : "plusieurs personnes écrivent…"; }
    else if (c.type === "dm") s = c.rel !== "accepted" ? (M.V3 ? "" : "pas encore en contact") : M.online.has(c.peerId) ? "en ligne" : T.seen ? M.t.seen(T.seen) : "";
    else if (c.type === "group") s = T.count == null ? "groupe" : (T.count + 1) + " membre" + (T.count ? "s" : "");
    else if (c.type === "channel") s = T.count == null ? "chaîne" : T.count + " abonné" + (T.count > 1 ? "s" : "");
    else if (c.type === "community") s = "communauté";
    else if (c.type === "room") s = "ouvert à tous les membres";
    el.textContent = s; el.className = cls + (s === "en ligne" ? " online-txt" : "");
  }

  /* ───────── recherche dans la discussion ───────── */
  const S = { hits: [], i: 0 };
  function openSearch() {
    const bar = $("#tSearch"); bar.hidden = false;
    const inp = bar.querySelector("input"); inp.value = ""; S.hits = []; S.i = 0; bar.querySelector(".s-count").textContent = "";
    inp.focus();
    S.off = S.off || M.esc.push(closeSearch);
  }
  function closeSearch() { $("#tSearch").hidden = true; S.off?.(); S.off = null; S.hits = []; }
  function runSearch(dir = 0) {
    const inp = $("#tSearch input"), q = inp.value.trim().toLowerCase(), cnt = $("#tSearch .s-count");
    if (!q) { cnt.textContent = ""; S.hits = []; return; }
    if (!dir) { S.hits = T.msgs.filter(m => prevText(m).toLowerCase().includes(q)).map(m => m.id); S.i = S.hits.length - 1; }
    else if (S.hits.length) S.i = (S.i + dir + S.hits.length) % S.hits.length;
    cnt.textContent = S.hits.length ? `${S.i + 1}/${S.hits.length}` : "Aucun résultat";
    if (S.hits.length) scrollTo(S.hits[S.i]);
  }

  /* ───────── message épinglé ───────── */
  function drawPin() {
    const bar = $("#tPin"), id = T.pins[T.pinIdx % Math.max(T.pins.length, 1)];
    if (!id) { bar.hidden = true; return; }
    const m = T.msgs.find(x => x.id === id);
    bar.hidden = false;
    bar.replaceChildren(...[h("span", { class: "pin-line" }), h("div", { class: "pin-txt" }, h("b", {}, T.pins.length > 1 ? `Message épinglé #${(T.pinIdx % T.pins.length) + 1}` : "Message épinglé"), h("span", {}, m ? prevText(m) : "Message plus ancien")),
      canPinHere() ? h("span", { class: "pin-x", role: "button", "aria-label": "Détacher", onclick: e => { e.stopPropagation(); if (m) togglePin(m); } }, M.ic("close", 18)) : null].filter(Boolean));
    bar.onclick = () => { scrollTo(id); T.pinIdx++; setTimeout(drawPin, 400); };
  }
  const canPinHere = () => M.V2 && !!T.chat && (T.chat.type === "dm" || ((T.chat.type === "group" || T.chat.type === "channel") && T.chat.owner));
  async function togglePin(m) {
    try { await M.pin(m, !T.pins.includes(m.id)); T.pins = await M.fetchPins(T.chat); drawPin(); render({}); M.ui.toast(T.pins.includes(m.id) ? "Message épinglé" : "Message détaché"); } catch (e) { fail(e); }
  }

  /* ───────── rendu des messages ───────── */
  const dkey = d => new Date(d).toDateString();
  const rxSig = m => m.rx.map(r => r.emoji + r.n + (r.mine ? "*" : "")).join("");

  const pendingMsgs = () => T.chat ? M.pendingFor(T.chat.key).map(i => ({ id: i.tmp, scope: M.scopeOf(T.chat), author: M.me, at: i.at, text: i.text, replyTo: i.replyTo, edited: null, fwd: null, read: false, file: null, gift: null, rx: [], pending: true, error: i.error })) : [];

  function render({ bottom = false } = {}) {
    const scroll = $("#scroll"), list = $("#msgs"), c = T.chat;
    const stick = bottom || atBottom();
    if (bottom) T.anchorUnread = false;
    const all = T.msgs.concat(pendingMsgs());
    const byId = new Map(all.map(m => [m.id, m]));
    const nodes = [], seenKeys = new Set();
    let prevDay = "", prev = null;
    all.forEach((m, i) => {
      const day = dkey(m.at);
      if (day !== prevDay) {
        const k = "day:" + day; seenKeys.add(k);
        let r = T.rows.get(k); if (!r) { r = { el: h("div", { class: "day" }, h("span", {}, M.t.day(m.at))) }; T.rows.set(k, r); }
        nodes.push(r.el); prevDay = day; prev = null;
      }
      if (T.unreadFrom === m.id) {
        seenKeys.add("unread");
        let r = T.rows.get("unread"); if (!r) { r = { el: h("div", { class: "unread-sep" }, h("span", {}, "Messages non lus")) }; T.rows.set("unread", r); }
        nodes.push(r.el);
      }
      const next = all[i + 1];
      const near = (a, b) => a && b && a.author === b.author && dkey(a.at) === dkey(b.at) && Math.abs(new Date(b.at) - new Date(a.at)) < ADMIN_MIN && !!a.fwd === !!b.fwd;
      const first = !near(prev, m), last = !near(m, next);
      const target = m.replyTo ? byId.get(m.replyTo) : null;
      const pinned = T.pins.includes(m.id);
      const sig = [m.id, m.text, m.edited, m.read, first, last, pinned, rxSig(m), target ? target.text + target.author : m.replyTo ? "?" : "", c.type, m.pending ? "p" + (m.error || "") : "", m.gift || "", T.sel ? (T.sel.has(m.id) ? "S" : "s") : "", M.gifts.size].join("|");
      seenKeys.add(m.id);
      let r = T.rows.get(m.id);
      if (!r || r.sig !== sig) { r = { sig, el: buildMsg(m, { first, last, target, pinned }) }; T.rows.set(m.id, r); }
      nodes.push(r.el); prev = m;
    });
    for (const k of [...T.rows.keys()]) if (!seenKeys.has(k)) T.rows.delete(k);
    if (!all.length) {
      const empty = c.type === "group" && !joined() ? "Rejoins le groupe pour lire et écrire." : c.type === "channel" ? "Aucune publication pour le moment." : c.type === "community" ? "Cette communauté regroupe des groupes : ouvre ses informations." : c.type === "dm" && !M.V3 && c.rel !== "accepted" ? "" : "Aucun message ici. Dis bonjour 👋";
      if (empty) nodes.push(h("div", { class: "t-note" }, empty));
    }
    let cur = list.firstChild;
    for (const n of nodes) { if (n === cur) cur = cur.nextSibling; else list.insertBefore(n, cur); }
    while (cur) { const nx = cur.nextSibling; cur.remove(); cur = nx; }
    if (stick) toBottom();
    T.pinBottom = stick;
    drawToBottom();
  }

  function replyNode(m, target) {
    const q = h("div", { class: "quote", role: "button" },
      h("b", { style: `color:${M.nameColor(target ? target.author : m.replyTo)}` }, target ? (target.author === M.me ? "Toi" : M.person(target.author).pseudo) : "Message"),
      h("span", {}, target ? prevText(target) : "Message d’origine"));
    q.addEventListener("click", e => { e.stopPropagation(); if (target) scrollTo(target.id); else M.ui.toast("Ce message est plus ancien."); });
    return q;
  }

  function buildMsg(m, { first, last, target, pinned }) {
    const c = T.chat, mine = m.author === M.me, ch = c.type === "channel";
    const out = mine && !ch, many = (c.type === "group" || c.type === "room") && !out;
    const kind = m.file ? M.fileKind(m.file.type) : null, txt = m.gift ? "" : visibleText(m);
    const big = !m.file && !m.replyTo && !m.fwd && M.bigEmoji(txt);
    const bubble = h("div", { class: "bubble" + (kind ? " k-" + kind : "") + (big ? " big" : "") + (kind && !txt ? " nt" : "") + (kind === "image" && !txt ? " overlay" : "") + (m.gift ? " k-gift nt" : "") });
    if (m.fwd) bubble.append(h("div", { class: "fwd" }, "Transféré de ", h("b", {}, m.fwd)));
    if (many && first) {
      const n = h("div", { class: "sender", role: "button", style: `color:${M.nameColor(m.author)}` }, M.person(m.author).pseudo);
      n.addEventListener("click", e => { e.stopPropagation(); if (m.author !== M.me) M.openChat("dm:" + m.author); });
      bubble.append(n);
    }
    if (m.replyTo) bubble.append(replyNode(m, target));
    if (m.gift) bubble.append(giftEl(m));
    else if (kind === "image") bubble.append(imageEl(m));
    else if (kind === "audio") bubble.append(voiceEl(m));
    else if (kind === "video") bubble.append(videoEl(m));
    else if (kind === "file") bubble.append(fileEl(m));
    const mw = m.rx.length ? 0 : 54 + (out && c.type === "dm" ? 20 : 0) + (m.edited ? 54 : 0) + (pinned ? 16 : 0);
    if (txt) {
      const tx = h("div", { class: "txt", style: `--mw:${mw}px` }, M.rich(txt));
      bubble.append(tx);
      // Traduction automatique des messages reçus (langue choisie dans le menu, fonction « translate »)
      const tk = { dm: "dm", room: "chat", space: "space" }[m.scope];
      if (!mine && tk && window.SX?.translate) SX.translate(tk, m.id, tx, txt);
    } else if (!kind && !m.gift) bubble.append(h("div", { class: "txt", style: `--mw:${mw}px` }, "…"));
    const meta = h("span", { class: "meta" + (m.rx.length ? " inline" : "") },
      pinned ? M.ic("pin", 13) : null, m.edited ? h("i", {}, "modifié") : null, h("time", {}, M.t.hm(m.at)),
      m.pending ? h("span", { class: "ticks" + (m.error ? " err" : "") }, M.ic(m.error ? "info" : "clock", 15))
        : out && c.type === "dm" ? h("span", { class: "ticks" + (m.read ? " read" : "") }, M.ic(m.read ? "checks" : "check", 16)) : null);
    if (m.rx.length) {
      bubble.append(h("div", { class: "rxs" }, m.rx.map(r =>
        h("button", { type: "button", class: "rx" + (r.mine ? " mine" : ""), onclick: e => { e.stopPropagation(); react(m, r.emoji); } }, h("span", {}, r.emoji), h("b", {}, String(r.n)))), meta));
    } else bubble.append(meta);
    const row = h("div", { class: "msg " + (out ? "out" : "in") + (first ? " first" : "") + (last ? " last" : "") + (ch ? " post" : "") + (T.sel ? " selmode" + (T.sel.has(m.id) ? " selected" : "") : "") + (m.pending ? " pending" : ""), "data-id": m.id });
    if (T.sel) row.append(h("span", { class: "sel-box" }, M.ic("check", 14)));
    if (many) {
      const p = M.person(m.author);
      row.append(last ? h("div", { class: "msg-av", role: "button", onclick: () => m.author !== M.me && M.openChat("dm:" + m.author) }, M.avatar({ title: p.pseudo, seed: m.author, url: p.avatar_url, emoji: p.avatar }, 34)) : h("div", { class: "msg-av sp" }));
    }
    row.append(bubble);
    return row;
  }

  const loadedImgs = new Set();
  function imageEl(m) {
    const img = h("img", { alt: m.file.name, loading: "lazy", draggable: "false" });
    const box = h("div", { class: "media", role: "button", tabindex: "0" }, img);
    // L'image change la hauteur en se chargeant : on reste collé en bas si on y était
    img.addEventListener("load", settle);
    const fetchImg = () => M.fileUrl(m.file).then(u => { img.src = u; }).catch(() => box.classList.add("broken"));
    if (M.dataSaver() && !loadedImgs.has(m.id)) {
      box.classList.add("saver");
      box.append(h("span", { class: "saver-btn" }, M.ic("download", 22), M.size(m.file.size) || "Photo"));
    } else fetchImg();
    box.addEventListener("click", async e => { e.stopPropagation(); if (box.classList.contains("saver")) { loadedImgs.add(m.id); box.classList.remove("saver"); box.querySelector(".saver-btn")?.remove(); fetchImg(); return; } try { M.ui.lightbox(await M.fileUrl(m.file), m.file.name); } catch (er) { fail(er); } });
    return box;
  }
  function giftEl(m) {
    const g = M.gifts.get(m.gift), note = (m.text.split(" · ")[1] || "").trim();
    return h("div", { class: "gift" }, h("div", { class: "gift-em" }, g ? g.emoji : "🎁"), h("b", {}, g ? g.name : "Cadeau"),
      h("small", {}, m.author === M.me ? "Cadeau envoyé" : "Cadeau reçu"), note ? h("span", {}, note) : null);
  }
  function videoEl(m) {
    const box = h("div", { class: "media vid", role: "button", tabindex: "0" }, h("div", { class: "vid-play" }, M.ic("play", 30)), h("small", {}, (M.size(m.file.size) || "Vidéo")));
    box.addEventListener("click", async e => {
      e.stopPropagation();
      if (box.querySelector("video")) return;
      try { const v = h("video", { src: await M.fileUrl(m.file), controls: true, playsinline: true, autoplay: true, preload: "metadata" }); v.addEventListener("loadedmetadata", settle); box.replaceChildren(v); } catch (er) { fail(er); }
    });
    return box;
  }
  function fileEl(m) {
    const f = m.file;
    const el = h("div", { class: "file", role: "button", tabindex: "0" }, h("div", { class: "file-ic" }, M.ic("file", 24)), h("div", { class: "file-in" }, h("b", {}, f.name), h("small", {}, M.size(f.size) || "Fichier")));
    el.addEventListener("click", async e => { e.stopPropagation(); try { const a = h("a", { href: await M.fileUrl(f, true), rel: "noopener", target: "_blank" }); document.body.append(a); a.click(); a.remove(); } catch (er) { fail(er); } });
    return el;
  }
  let playing = null;
  function voiceEl(m) {
    const f = m.file, seed = M.hash(m.id);
    const bars = Array.from({ length: 30 }, (_, i) => h("span", { style: `height:${25 + ((seed >> (i % 24)) * 7 + i * 13) % 70}%` }));
    const btn = h("button", { type: "button", class: "v-play", "aria-label": "Lire" }, M.ic("play", 20));
    const time = h("small", {}, M.t.dur(f.dur));
    const wave = h("div", { class: "v-wave" }, bars);
    let audio = null;
    const paint = () => {
      const p = audio && audio.duration ? audio.currentTime / audio.duration : 0;
      bars.forEach((b, i) => b.classList.toggle("on", i / bars.length < p));
      time.textContent = audio && !audio.paused ? M.t.dur(audio.currentTime) : M.t.dur(f.dur);
    };
    const setIcon = pl => btn.replaceChildren(M.ic(pl ? "pause" : "play", 20));
    const ensure = async () => {
      if (audio) return audio;
      audio = new Audio(await M.fileUrl(f));
      audio.addEventListener("timeupdate", paint);
      audio.addEventListener("ended", () => { setIcon(false); audio.currentTime = 0; paint(); });
      audio.addEventListener("pause", () => setIcon(false));
      audio.addEventListener("play", () => setIcon(true));
      return audio;
    };
    btn.addEventListener("click", async e => {
      e.stopPropagation();
      try {
        const a = await ensure();
        if (a.paused) { if (playing && playing !== a) playing.pause(); playing = a; await a.play(); } else a.pause();
      } catch (er) { fail(er); }
    });
    wave.addEventListener("click", async e => {
      e.stopPropagation();
      try { const a = await ensure(); const r = wave.getBoundingClientRect(); if (a.duration) { a.currentTime = a.duration * ((e.clientX - r.left) / r.width); paint(); } } catch (er) { fail(er); }
    });
    return h("div", { class: "voice" }, btn, h("div", { class: "v-body" }, wave, time));
  }

  async function scrollTo(id) {
    let tries = 0;
    while (!T.rows.has(id) && T.more && tries++ < 8) { if (!(await loadOlder())) break; }
    const r = T.rows.get(id);
    if (!r) { M.ui.toast("Message introuvable."); return; }
    centerEl(r.el, true);
    r.el.classList.add("flash"); setTimeout(() => r.el.classList.remove("flash"), 1400);
  }

  function drawToBottom() {
    const b = $("#toBottom"), far = $("#scroll").scrollHeight - $("#scroll").scrollTop - $("#scroll").clientHeight > 360;
    b.hidden = !far && !T.newCount;
    b.querySelector(".nb")?.remove();
    if (T.newCount) b.append(h("span", { class: "nb" }, String(T.newCount)));
  }

  /* ───────── sélection multiple ───────── */
  function startSelect(m) { T.sel = new Set([m.id]); T.selOff = M.esc.push(endSelect); drawSel(); render({}); }
  function endSelect() { if (!T.sel) return; T.sel = null; T.selOff?.(); T.selOff = null; drawSel(); render({}); }
  function toggleSel(id) {
    if (!T.sel) return;
    if (T.sel.has(id)) T.sel.delete(id); else T.sel.add(id);
    if (!T.sel.size) { endSelect(); return; }
    drawSel(); render({});
  }
  function drawSel() {
    const bar = $("#tSel"); bar.hidden = !T.sel; $(".t-head").hidden = !!T.sel;
    if (!T.sel) return;
    const chosen = () => T.msgs.filter(x => T.sel.has(x.id));
    bar.replaceChildren(...[M.ibtn("close", "Annuler", endSelect), h("b", {}, T.sel.size + (T.sel.size > 1 ? " sélectionnés" : " sélectionné")), h("span", { class: "grow" }),
      M.ibtn("forward", "Transférer", () => { const l = chosen(); endSelect(); forward(l); }),
      M.ibtn("trash", "Supprimer", () => { const l = chosen(); endSelect(); delMany(l); }, "danger")]);
  }
  function delMany(list) {
    if (!list.length) return;
    const cb = h("input", { type: "checkbox", checked: true });
    const canAll = M.V2 && T.chat.type !== "saved" && list.some(canDeleteAll);
    M.ui.modal({
      title: "Supprimer", body: h("div", {}, h("p", { class: "modal-text" }, "Supprimer " + list.length + " message" + (list.length > 1 ? "s" : "") + " ?"), canAll ? h("label", { class: "check" }, cb, h("span", {}, "Supprimer aussi pour les autres quand c’est possible")) : null),
      actions: [{ label: "Annuler" }, { label: "Supprimer", danger: true, onclick: async close => {
        for (const m of list) { try { if (M.V2) await M.remove(m, canDeleteAll(m) && (T.chat.type === "saved" || cb.checked)); else if (canDeleteAny(m)) await M.remove(m, true); } catch (e) { /* on continue avec les suivants */ } }
        close(); T.msgs = T.msgs.filter(x => !list.some(l => l.id === x.id)); render({}); M.refreshChats(); T.refresh();
      } }]
    });
  }

  /* ───────── actions sur un message ───────── */
  const canRespond = () => { const c = T.chat; return !!c && composerAllowed(c); };
  function composerAllowed(c) {
    if (c.type === "dm") return M.V3 ? c.rel !== "blocked" : c.rel === "accepted";
    if (c.type === "group") return joined();
    if (c.type === "channel") return !!c.owner;
    if (c.type === "community") return false;
    return true;
  }
  const canReplyTo = () => canRespond() && (M.V2 || T.chat.type === "room");
  const canReactTo = () => M.V2 && T.chat.type !== "saved" && (T.chat.type !== "group" || joined()) && (T.chat.type !== "dm" || T.chat.rel === "accepted");
  const canEditMsg = m => M.V2 && m.author === M.me && Date.now() - new Date(m.at) < 48 * 3600e3;
  const canDeleteAll = m => m.author === M.me || (T.chat.type === "group" || T.chat.type === "channel") && T.chat.owner || T.chat.type === "saved";
  const canDeleteAny = m => M.V2 ? true : (m.author === M.me && (T.chat.type === "room" || T.chat.type === "group" || T.chat.type === "channel"));

  function msgMenu(m, x, y) {
    const mine = m.author === M.me;
    if (m.pending) {
      M.ui.menu([m.error ? { icon: "send", label: "Réessayer", onclick: () => M.retryPending(m.id) } : null, { icon: "trash", label: "Supprimer", danger: true, onclick: () => M.dropPending(m.id) }], { x, y });
      return;
    }
    const items = [];
    if (canReplyTo()) items.push({ icon: "reply", label: "Répondre", onclick: () => setReply(m) });
    items.push({ icon: "forward", label: "Transférer", onclick: () => forward(m) });
    if (canPinHere() && T.chat.type !== "room") items.push({ icon: "pin", label: T.pins.includes(m.id) ? "Détacher" : "Épingler", onclick: () => togglePin(m) });
    if (canEditMsg(m)) items.push({ icon: "edit", label: "Modifier", onclick: () => startEdit(m) });
    if (m.file) items.push({ icon: "download", label: "Télécharger", onclick: async () => { try { const a = h("a", { href: await M.fileUrl(m.file, true), rel: "noopener", target: "_blank" }); document.body.append(a); a.click(); a.remove(); } catch (e) { fail(e); } } });
    items.push({ icon: "check", label: "Sélectionner", onclick: () => startSelect(m) });
    if (canDeleteAny(m)) items.push({ sep: true }, { icon: "trash", label: "Supprimer", danger: true, onclick: () => del(m) });
    M.ui.menu(items, { x, y, reactions: canReactTo() ? M.ui.QUICK : null, onReact: e => react(m, e) });
  }

  async function react(m, emoji) {
    try { await M.react(m, emoji); await T.refresh(); } catch (e) { fail(e); }
  }

  async function del(m) {
    const all = canDeleteAll(m), hide = M.V2 && T.chat.type !== "saved";
    let everyone = all;
    const body = h("div", {}, h("p", { class: "modal-text" }, "Supprimer ce message ?"));
    if (all && hide) {
      const who = T.chat.type === "dm" ? "pour " + T.chat.title : "pour tout le monde";
      const cb = h("input", { type: "checkbox", checked: true });
      cb.addEventListener("change", () => { everyone = cb.checked; });
      body.append(h("label", { class: "check" }, cb, h("span", {}, "Supprimer aussi " + who)));
    }
    M.ui.modal({
      title: "Supprimer le message", body,
      actions: [{ label: "Annuler" }, { label: "Supprimer", danger: true, onclick: async close => { await M.remove(m, hide ? everyone : true); close(); T.msgs = T.msgs.filter(x => x.id !== m.id); render({}); M.refreshChats(); } }]
    });
  }

  /* ───────── transfert ───────── */
  function forward(m0) {
    const arr = Array.isArray(m0) ? m0 : [m0];
    const targets = [...M.chats.values()].filter(c => c.type === "dm" ? c.rel === "accepted" : c.type === "channel" ? c.owner : ["group", "saved", "room"].includes(c.type));
    const list = h("div", { class: "pick-list" });
    const q = h("input", { type: "search", class: "input", placeholder: "Rechercher une discussion" });
    const draw = () => {
      const low = q.value.trim().toLowerCase();
      list.replaceChildren(...targets.filter(c => !low || c.title.toLowerCase().includes(low)).map(c => {
        const el = h("div", { class: "row", role: "button", tabindex: "0" }, M.avatar(c, 42), h("div", { class: "row-main" }, h("div", { class: "row-top" }, h("span", { class: "row-title" }, h("b", {}, c.title)))));
        el.addEventListener("click", async () => {
          dlg.close();
          try { for (const x of arr) await forwardTo(c, x); M.ui.toast((arr.length > 1 ? "Messages transférés à " : "Message transféré à ") + c.title); M.refreshChats(); if (c.key === T.chat?.key) T.refresh(); } catch (e) { fail(e); }
        });
        return el;
      }));
      if (!list.children.length) list.append(h("div", { class: "t-note" }, "Aucune discussion."));
    };
    q.addEventListener("input", draw);
    const dlg = M.ui.modal({ title: "Transférer à…", body: [q, list], wide: false });
    draw();
  }
  async function forwardTo(c, m) {
    const from = m.fwd || (m.author === M.me ? M.meName : M.person(m.author).pseudo);
    const text = visibleText(m);
    let file = null;
    if (m.file) {
      const dest = c.type === "room" ? "chat-files" : "msg-files";
      const path = `${M.me}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${M.extOf(m.file.name) || "bin"}`;
      const r = await M.db.storage.from(m.file.bucket).copy(m.file.path, path, m.file.bucket === dest ? undefined : { destinationBucket: dest });
      if (r.error) throw new Error("Ce fichier ne peut pas être transféré.");
      file = { ...m.file, path, bucket: dest };
    }
    const sent = (M.V2 && c.type !== "room") || c.type === "saved" ? { text, file, fwd: from } : { text: "↪ " + from + " : " + text, file };
    await M.send(c, sent);
  }

  /* ───────── réponse / modification ───────── */
  function setReply(m) {
    T.edit = null; T.reply = m; drawComposerBar(); T.ta?.focus();
  }
  function startEdit(m) {
    T.reply = null; T.edit = m; drawComposerBar();
    T.ta.value = visibleText(m); autosize(); updateAction(); T.ta.focus();
  }
  function cancelBar() {
    if (T.edit) { T.ta.value = ""; autosize(); }
    T.reply = null; T.edit = null; drawComposerBar(); updateAction();
  }
  function drawComposerBar() {
    const bar = T.bar; if (!bar) return;
    const m = T.edit || T.reply;
    if (!m) { bar.hidden = true; bar.replaceChildren(); return; }
    bar.hidden = false;
    bar.replaceChildren(
      M.ic(T.edit ? "edit" : "reply", 22),
      h("div", { class: "bar-txt" }, h("b", {}, T.edit ? "Modifier le message" : "Répondre à " + (m.author === M.me ? "toi" : M.person(m.author).pseudo)), h("span", {}, prevText(m))),
      M.ibtn("close", "Annuler", cancelBar));
  }

  /* ───────── bas de page : barrières et zone d'écriture ───────── */
  function gate(c) {
    const box = h("div", { class: "gate" });
    const btn = (label, fn, cls = "") => { const b = h("button", { type: "button", class: "btn " + cls }, label); b.addEventListener("click", async () => { b.disabled = true; try { await fn(); } catch (e) { fail(e); b.disabled = false; } }); return b; };
    if (c.type === "dm") {
      if (M.V3) {
        const mineBlock = c.contact && c.contact.blocked_by === M.me;
        box.append(h("p", {}, mineBlock ? "Tu as bloqué ce membre." : "Cette discussion n’est pas disponible."));
        if (mineBlock) box.append(btn("Débloquer", async () => {
          const r = await M.db.rpc("sx_block", { p_user: c.peerId, p_block: false });
          if (r.error) throw r.error;
          M.temp.delete(c.key); await M.refreshChats(); T.chat = await M.dmChat(c.peerId); drawHead(); drawFoot();
        }, "primary"));
        return box;
      }
      if (c.rel === "none") {
        const note = h("input", { class: "input", maxlength: "200", placeholder: "Petit mot (facultatif, sans lien)" });
        box.append(h("p", {}, "Pour discuter, envoie d’abord une invitation à ", h("b", {}, c.title), "."), note,
          btn("Envoyer l’invitation", async () => {
            const r = await M.db.rpc("fv_invite", { p_to: c.peerId, p_msg: /https?:|www\./i.test(note.value) ? "" : note.value });
            if (r.error) throw r.error;
            M.temp.delete(c.key); await M.refreshChats();
            const fresh = await M.dmChat(c.peerId); T.chat = fresh; drawHead(); drawFoot(); M.ui.toast(r.data === "accepted" ? "Vous pouvez discuter !" : "Invitation envoyée");
          }, "primary"));
      } else if (c.rel === "pending:me") box.append(h("p", {}, "Invitation envoyée. Tu pourras écrire dès qu’elle sera acceptée."));
      else if (c.rel === "pending:them") {
        box.append(h("p", {}, h("b", {}, c.title), " veut discuter avec toi."));
        const row = h("div", { class: "gate-row" });
        for (const [l, k, cls] of [["Accepter", "accept", "primary"], ["Refuser", "decline", ""], ["Bloquer", "block", "danger"]])
          row.append(btn(l, async () => { const r = await M.db.rpc("fv_respond", { p_id: c.contact.id, p_action: k }); if (r.error) throw r.error; M.temp.delete(c.key); await M.refreshChats(); if (k === "accept") { T.chat = await M.dmChat(c.peerId); drawHead(); drawFoot(); load(); } else goBack(); }, cls));
        box.append(row);
      } else box.append(h("p", {}, "Cette discussion n’est pas disponible."));
      return box;
    }
    if (c.type === "group" || c.type === "channel") {
      const label = c.type === "channel" ? "S’abonner" : "Rejoindre le groupe";
      return h("div", { class: "gate join" }, btn(label, async () => {
        const r = await M.db.from("space_members").insert({ space_id: c.id, user_id: M.me });
        if (r.error) throw r.error;
        M.temp.delete(c.key); await M.refreshChats();
        T.chat = M.chats.get(c.key) || c; drawFoot(); drawStatus(); load();
      }, "link"));
    }
    return box.append(h("p", {}, c.type === "community" ? "Les communautés regroupent des groupes : ouvre ses informations." : "")), box;
  }

  const emojiBtnTitle = "Émojis";
  const footSig = () => T.chat ? [T.chat.type, T.chat.type === "group" || T.chat.type === "channel" ? joined() : "", composerAllowed(T.chat)].join("|") : "";
  function drawFoot() {
    const c = T.chat, foot = $("#foot");
    foot.replaceChildren();
    T.ta = T.bar = null; T.footSig = footSig();
    if (!composerAllowed(c)) {
      if (c.type === "channel" && joined()) {
        foot.append(h("div", { class: "gate join" }, h("button", { type: "button", class: "btn link", onclick: async () => { const p = M.pref(c.key); await M.setPref(c.key, { muted: !p.muted }); drawFoot(); } }, M.pref(c.key).muted ? "Activer les notifications" : "Couper les notifications")));
      } else foot.append(gate(c));
      return;
    }
    const files = c.type === "room" || M.V2;
    T.bar = h("div", { class: "c-bar", hidden: true });
    const ta = T.ta = h("textarea", { rows: "1", maxlength: "4000", placeholder: c.type === "channel" ? "Publier…" : "Écris un message…", "aria-label": "Message", enterkeyhint: "send" });
    const emojiBtn = M.ibtn("smile", emojiBtnTitle, () => toggleEmoji(), "c-ic");
    const giftBtn = M.V3 && c.type === "dm" ? M.ibtn("gift", "Envoyer un cadeau", () => M.panels.gifts(c), "c-ic") : null;
    const attach = files ? M.ibtn("attach", "Joindre un fichier", () => T.file.click(), "c-ic") : null;
    T.file = h("input", { type: "file", hidden: true, accept: "image/*,video/mp4,video/quicktime,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip" });
    T.file.addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) preview(f); });
    T.act = h("button", { type: "button", class: "c-act", "aria-label": "Envoyer" });
    T.act.addEventListener("click", () => { if (T.recording) finishRec(); else if (T.act.dataset.mode === "mic") startRec(); else submit(); });
    T.box = h("div", { class: "c-box" }, emojiBtn, ta, giftBtn, attach, T.file);
    T.recBar = h("div", { class: "rec-bar", hidden: true });
    T.emoji = h("div", { class: "emoji-panel", hidden: true }, EMOJI.map(e => h("button", { type: "button", onclick: () => insertEmoji(e) }, e)));
    foot.append(T.bar, h("form", { class: "composer", onsubmit: e => { e.preventDefault(); submit(); } }, T.box, T.recBar, T.act), T.emoji);
    ta.addEventListener("input", () => { autosize(); updateAction(); M.draft.set(c.key, ta.value); if (ta.value) M.sendTyping(); });
    ta.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(hover:hover)").matches) { e.preventDefault(); submit(); }
      else if (e.key === "Escape" && (T.reply || T.edit)) { e.stopPropagation(); cancelBar(); }
      else if ((e.ctrlKey || e.metaKey) && /^[bie]$/i.test(e.key)) { e.preventDefault(); wrapSel({ b: "**", i: "__", e: "`" }[e.key.toLowerCase()]); }
      else if (e.key === "ArrowUp" && !ta.value && !T.edit) { const last = [...T.msgs].reverse().find(m => m.author === M.me); if (last && canEditMsg(last)) { e.preventDefault(); startEdit(last); } }
    });
    ta.addEventListener("paste", e => { const f = [...(e.clipboardData?.files || [])][0]; if (f && files) { e.preventDefault(); preview(f); } });
    ta.value = M.draft.get(c.key); autosize(); updateAction(); drawComposerBar();
  }
  function wrapSel(mark) {
    const ta = T.ta, a = ta.selectionStart, b = ta.selectionEnd, sel = ta.value.slice(a, b);
    ta.value = ta.value.slice(0, a) + mark + sel + mark + ta.value.slice(b);
    ta.selectionStart = a + mark.length; ta.selectionEnd = b + mark.length; ta.focus(); autosize(); updateAction(); M.draft.set(T.chat.key, ta.value);
  }
  function autosize() { const ta = T.ta; ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 140) + "px"; }
  function updateAction() {
    const act = T.act; if (!act || !T.ta) return;
    const mic = !T.ta.value.trim() && !T.edit && !T.recording && M.V2 && T.chat.type !== "room" && !!window.MediaRecorder && !!navigator.mediaDevices;
    act.dataset.mode = mic ? "mic" : "send";
    act.setAttribute("aria-label", mic ? "Message vocal" : "Envoyer");
    act.replaceChildren(M.ic(mic ? "mic" : "send", 24));
  }
  function toggleEmoji() { T.emoji.hidden = !T.emoji.hidden; }
  function insertEmoji(e) {
    const ta = T.ta, s = ta.selectionStart ?? ta.value.length, en = ta.selectionEnd ?? s;
    ta.value = ta.value.slice(0, s) + e + ta.value.slice(en);
    ta.selectionStart = ta.selectionEnd = s + e.length; ta.focus(); autosize(); updateAction(); M.draft.set(T.chat.key, ta.value); M.sendTyping();
  }

  /* ───────── envoi ───────── */
  async function submit() {
    const c = T.chat, ta = T.ta; if (!c || !ta || T.sending) return;
    const text = ta.value.trim();
    if (T.edit) {
      if (!text) { M.ui.toast("Le message ne peut pas être vide."); return; }
      const m = T.edit;
      try { T.sending = true; if (text !== visibleText(m)) await M.edit(m, text); ta.value = ""; M.draft.set(c.key, ""); T.edit = null; drawComposerBar(); autosize(); updateAction(); await T.refresh(); } catch (e) { fail(e); } finally { T.sending = false; }
      return;
    }
    if (!text) return;
    const reply = T.reply?.id || null;
    T.sending = true;
    ta.value = ""; M.draft.set(c.key, ""); autosize(); updateAction(); T.emoji.hidden = true;
    T.reply = null; drawComposerBar();
    M.queue(c, { text, replyTo: reply });
    c.last = { text: text.replace(/\s+/g, " ").slice(0, 120), at: new Date().toISOString(), mine: true, read: false }; c.at = c.last.at;
    render({ bottom: true }); M.emit("chats");
    T.sending = false; ta.focus();
  }
  function pushLocal(m) {
    const c = T.chat;
    if (!T.msgs.some(x => x.id === m.id)) T.msgs.push(m);
    render({ bottom: true });
    c.last = { text: (m.text || "").replace(/\s+/g, " ").slice(0, 120), at: m.at, mine: true, read: false }; c.at = m.at;
    M.emit("chats");
    M.refreshChats();
  }

  /* ───────── fichiers ───────── */
  function preview(file) {
    const c = T.chat;
    if (!M.allowedFile(file)) { M.ui.toast("Type non autorisé : photos, PDF, Word, Excel, PowerPoint, TXT et ZIP."); return; }
    if (file.size > M.maxSize(file)) { M.ui.toast("Fichier trop volumineux (25 Mo pour une photo, 10 Mo pour un document)."); return; }
    const isImg = M.fileKind(M.mimeOf(file)) === "image";
    const url = isImg ? URL.createObjectURL(file) : null;
    const cap = h("input", { class: "input", maxlength: "1000", placeholder: "Légende (facultatif)", value: T.ta?.value || "" });
    const body = [isImg ? h("img", { class: "pv-img", src: url, alt: "" }) : h("div", { class: "file pv-file" }, h("div", { class: "file-ic" }, M.ic("file", 24)), h("div", { class: "file-in" }, h("b", {}, file.name), h("small", {}, M.size(file.size)))), cap];
    M.ui.modal({
      title: "Envoyer " + (isImg ? "une photo" : "un fichier"), body,
      onclose: () => url && URL.revokeObjectURL(url),
      actions: [{ label: "Annuler" }, { label: "Envoyer", primary: true, onclick: async close => {
        const f = await M.shrink(file);
        const meta = await M.upload(c, f);
        const m = await M.send(c, { text: cap.value, file: meta, replyTo: T.reply?.id || null });
        if (T.ta && cap.value === T.ta.value) { T.ta.value = ""; M.draft.set(c.key, ""); autosize(); updateAction(); }
        T.reply = null; drawComposerBar(); close();
        if (T.chat === c) pushLocal(m);
      } }]
    });
  }

  /* ───────── messages vocaux ───────── */
  const R = {};
  async function startRec() {
    if (T.recording) return;
    try {
      R.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) { M.ui.toast(e.name === "NotAllowedError" ? "Autorise le micro pour enregistrer." : "Micro indisponible."); return; }
    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find(t => MediaRecorder.isTypeSupported(t));
    R.chunks = []; R.rec = new MediaRecorder(R.stream, type ? { mimeType: type } : undefined);
    R.rec.addEventListener("dataavailable", e => e.data.size && R.chunks.push(e.data));
    R.start = Date.now(); R.rec.start(250);
    T.recording = true; T.box.hidden = true; T.recBar.hidden = false; T.emoji.hidden = true;
    const time = h("span", { class: "rec-t" }, "0:00");
    T.recBar.replaceChildren(M.ibtn("trash", "Annuler l’enregistrement", () => stopRec(true), "c-ic danger"), h("i", { class: "rec-dot" }), time);
    R.timer = setInterval(() => { const s = (Date.now() - R.start) / 1000; time.textContent = M.t.dur(s); if (s >= 300) finishRec(); }, 250);
    updateAction();
    R.offEsc = M.esc.push(() => stopRec(true));
  }
  function cleanRec() {
    clearInterval(R.timer); R.stream?.getTracks().forEach(t => t.stop()); R.stream = null;
    R.offEsc?.(); R.offEsc = null;
    T.recording = false;
    if (T.box) { T.box.hidden = false; T.recBar.hidden = true; updateAction(); }
  }
  function stopRec(discard) {
    if (!T.recording) return;
    R.rec.onstop = null; try { R.rec.stop(); } catch (e) {}
    cleanRec();
  }
  function finishRec() {
    if (!T.recording) return;
    const c = T.chat, dur = (Date.now() - R.start) / 1000, rec = R.rec, chunks = R.chunks;
    rec.addEventListener("stop", async () => {
      if (dur < 0.7) { M.ui.toast("Message vocal trop court."); return; }
      const mime = (rec.mimeType || "audio/webm").split(";")[0], ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
      const file = new File(chunks, "vocal." + ext, { type: mime });
      try {
        const meta = await M.upload(c, file, dur);
        const m = await M.send(c, { file: meta, replyTo: T.reply?.id || null });
        T.reply = null; if (T.chat === c) { drawComposerBar(); pushLocal(m); }
      } catch (e) { fail(e); }
    }, { once: true });
    try { rec.stop(); } catch (e) {}
    cleanRec();
  }

  /* ───────── événements généraux ───────── */
  T.init = () => {
    const root = $("#thread");
    T.jump = scrollTo;
    T.redrawHead = () => { if (T.chat) drawHead(); };
    root.append(
      h("header", { class: "t-head" },
        h("button", { type: "button", class: "ibtn back", "aria-label": "Retour", onclick: goBack }, M.ic("back", 22)),
        h("div", { class: "t-peer", role: "button", tabindex: "0", onclick: () => T.chat && M.panels.info(T.chat) }, h("span", { id: "tAv" }), h("div", { class: "t-names" }, h("b", { id: "tTitle" }), h("small", { id: "tStatus" }))),
        h("div", { class: "t-actions", id: "tActions" })),
      h("div", { class: "t-sel", id: "tSel", hidden: true }),
      h("div", { class: "t-search", id: "tSearch", hidden: true },
        h("input", { class: "input", type: "search", placeholder: "Rechercher dans la discussion", "aria-label": "Rechercher" }), h("span", { class: "s-count" }),
        M.ibtn("chevron", "Résultat précédent", () => runSearch(-1), "up"), M.ibtn("chevron", "Résultat suivant", () => runSearch(1)), M.ibtn("close", "Fermer la recherche", closeSearch)),
      h("div", { class: "t-pin", id: "tPin", role: "button", tabindex: "0", hidden: true }),
      h("div", { class: "t-scroll", id: "scroll" }, h("div", { class: "t-list", id: "msgs" })),
      h("button", { type: "button", class: "to-bottom", id: "toBottom", hidden: true, "aria-label": "Aller au dernier message", onclick: () => { T.newCount = 0; toBottom(); drawToBottom(); if (T.chat?.unread) M.markRead(T.chat); } }, M.ic("chevron", 24)),
      h("footer", { class: "t-foot", id: "foot" }));
    const inp = $("#tSearch input");
    inp.addEventListener("input", () => runSearch(0));
    inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); runSearch(e.shiftKey ? -1 : 1); } });

    const scroll = $("#scroll"), list = $("#msgs");
    for (const ev of ["wheel", "touchstart", "pointerdown", "keydown"]) scroll.addEventListener(ev, () => { T.anchorUnread = false; }, { passive: true });
    scroll.addEventListener("scroll", () => {
      if (scroll.scrollTop < 140) loadOlder();
      T.pinBottom = atBottom();
      if (atBottom()) { if (T.newCount) T.newCount = 0; if (T.chat?.unread && !document.hidden) M.markRead(T.chat); }
      drawToBottom();
    }, { passive: true });

    // Seules les bulles réagissent (pas l'espace vide à côté)
    list.addEventListener("click", e => {
      if (!T.sel) return;
      const row = e.target.closest?.(".msg[data-id]");
      if (!row) return;
      e.preventDefault(); e.stopPropagation(); toggleSel(row.dataset.id);
    }, true);
    const rowOf = t => t.closest?.(".bubble") ? t.closest(".msg") : null;
    const msgOf = el => el && (T.msgs.find(m => m.id === el.dataset.id) || pendingMsgs().find(m => m.id === el.dataset.id));
    list.addEventListener("contextmenu", e => { const m = msgOf(rowOf(e.target)); if (!m) return; e.preventDefault(); msgMenu(m, e.clientX, e.clientY); });
    list.addEventListener("dblclick", e => { const m = msgOf(rowOf(e.target)); if (!m || e.target.closest("a,button,.media,.voice,.file")) return; if (canReactTo()) react(m, "❤️"); else if (canReplyTo()) setReply(m); });
    // tactile : appui long = menu, balayage vers la gauche = répondre
    let t0 = null, lp = null;
    list.addEventListener("touchstart", e => {
      const row = rowOf(e.target), m = msgOf(row); if (!m) return;
      const tt = e.touches[0]; t0 = { x: tt.clientX, y: tt.clientY, row, m, dx: 0 };
      lp = setTimeout(() => { if (t0) { navigator.vibrate?.(12); msgMenu(m, t0.x, t0.y); t0 = null; } }, 480);
    }, { passive: true });
    list.addEventListener("touchmove", e => {
      if (!t0) return; const tt = e.touches[0], dx = tt.clientX - t0.x, dy = tt.clientY - t0.y;
      if (Math.abs(dy) > 14 || Math.abs(dx) > 10) clearTimeout(lp);
      if (Math.abs(dy) < 24 && dx < -8) { t0.dx = dx; t0.row.firstElementChild && (t0.row.style.transform = `translateX(${Math.max(dx, -70)}px)`); }
    }, { passive: true });
    list.addEventListener("touchend", () => {
      clearTimeout(lp); if (!t0) return;
      t0.row.style.transform = "";
      if (t0.dx < -60 && canReplyTo()) { navigator.vibrate?.(8); setReply(t0.m); }
      t0 = null;
    });

    // glisser-déposer un fichier
    root.addEventListener("dragover", e => { if (e.dataTransfer?.types?.includes("Files") && T.file) { e.preventDefault(); root.classList.add("drop"); } });
    root.addEventListener("dragleave", e => { if (e.target === root || !root.contains(e.relatedTarget)) root.classList.remove("drop"); });
    root.addEventListener("drop", e => { root.classList.remove("drop"); const f = e.dataTransfer?.files?.[0]; if (f && T.file) { e.preventDefault(); preview(f); } });

    M.on("typing", drawStatus);
    M.on("presence", drawStatus);
    M.on("chats", () => {
      if (!T.chat) return;
      const fresh = M.chats.get(T.chat.key);
      if (fresh && fresh !== T.chat) { const conv = T.chat.convId; T.chat = fresh; if (!fresh.convId && conv) fresh.convId = conv; }
      if (footSig() !== T.footSig) { drawFoot(); render({}); }
      if (T.chat.rel !== T.headRel) drawHead();
      if (T.chat.unread && !document.hidden && atBottom() && T.msgs.length) M.markRead(T.chat);
    });
    M.on("rt", () => { clearTimeout(T.rtTimer); T.rtTimer = setTimeout(() => { T.refresh(); M.refreshChats(); }, 350); });
    M.on("delivered", ({ key, msg }) => { if (T.chat && T.chat.key === key && !T.msgs.some(x => x.id === msg.id)) T.msgs.push(msg); });
    M.on("outbox", () => { if (T.chat) render({}); });
    M.on("sent", () => { T.refresh(); M.refreshChats(); });
    M.on("net", () => { if (M.net.online) { T.refresh(); M.refreshChats(); } });
    const tick = () => { if (T.chat) T.refresh(); setTimeout(tick, M.pollMs(6000)); };
    setTimeout(tick, M.pollMs(6000));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { T.refresh(); M.refreshChats(); } });
  };
})();
