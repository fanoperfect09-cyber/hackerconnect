/* Sociax Messenger : noyau (outils, données Supabase, temps réel).
   Fonctionne sur la base actuelle ; les nouveautés (réactions, modification, épingles, vocaux, messages
   enregistrés…) s'activent dès que supabase/migrations/20261220_messagerie_v2.sql a été exécutée (M.V2). */
(() => {
  "use strict";
  const SX = window.SX, db = SX.db;
  const M = window.MSG = {
    db, V2: false, me: null, meName: "", ghost: false,
    chats: new Map(), temp: new Map(), invites: [], people: new Map(), prefs: new Map(), online: new Set()
  };

  /* ───────── événements ───────── */
  const handlers = {};
  M.on = (name, fn) => ((handlers[name] ||= []).push(fn), fn);
  M.emit = (name, data) => (handlers[name] || []).forEach(fn => { try { fn(data); } catch (e) { console.error(name, e); } });

  /* ───────── DOM ───────── */
  M.$ = (sel, root = document) => root.querySelector(sel);
  M.h = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k === "style") e.style.cssText = v;
      else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    const add = k => {
      if (k == null || k === false) return;
      if (Array.isArray(k)) k.forEach(add);
      else e.append(k.nodeType ? k : document.createTextNode(String(k)));
    };
    kids.forEach(add);
    return e;
  };
  const h = M.h;

  /* ───────── icônes (dessin maison, trait 1,8) ───────── */
  const P = {
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    more: '<circle cx="12" cy="5.5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="18.5" r="1.2"/>',
    send: '<path d="M3.5 20.5L21 12 3.5 3.5v6.5l11 2-11 2z"/>',
    attach: '<path d="M20.5 11.5l-8.2 8.2a5 5 0 0 1-7-7l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.8 1.8 0 0 1-2.5-2.5l7.9-7.9"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.2a4.2 4.2 0 0 0 7 0M9 9.8h.01M15 9.8h.01"/>',
    reply: '<path d="M9.5 7.5V4L3 10.5 9.5 17v-3.8c5.5 0 8.5 1.6 11 5.3-.8-6.2-4.2-10.4-11-10z"/>',
    forward: '<path d="M14.5 7.5V4L21 10.5 14.5 17v-3.8c-5.5 0-8.5 1.6-11 5.3.8-6.2 4.2-10.4 11-10z"/>',
    edit: '<path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0 0-3l-1-1a2.1 2.1 0 0 0-3 0L4 16zM14 6.5l3.5 3.5"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5.5M14 11v5.5"/>',
    pin: '<path d="M9 3.5h6l-1 5.5 3 3.5H7l3-3.5zM12 12.5V21"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    checks: '<path d="M2.5 12.5L7 17l8.5-9.5M11 15.5l1.5 1.5L21.5 7.5"/>',
    phone: '<path d="M6.5 3.5h3l1.8 4.5-2.2 1.4a11 11 0 0 0 5.5 5.5l1.4-2.2 4.5 1.8v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7 2 2 0 0 1 6.5 3.5z"/>',
    video: '<rect x="3" y="6.5" width="12" height="11" rx="2.5"/><path d="M15 10.5l6-3.2v9.4l-6-3.2z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 20.5c0-3.8 3.6-6 8-6s8 2.2 8 6"/>',
    users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 19.5c0-3.3 3-5 6.5-5s6.5 1.7 6.5 5M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14.8c2 .6 3.5 2 3.5 4.7"/>',
    channel: '<path d="M3 10v4a1 1 0 0 0 1 1h3l8 4V5L7 9H4a1 1 0 0 0-1 1zM18.5 9a4 4 0 0 1 0 6"/>',
    bookmark: '<path d="M6.5 3.5h11v17L12 16.5l-5.5 4z"/>',
    sliders: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
    archive: '<rect x="3.5" y="4" width="17" height="4.5" rx="1"/><path d="M5 8.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8.5M10 12.5h4"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>',
    bellOff: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0M4 4l16 16"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chevron: '<path d="M6 9.5l6 6 6-6"/>',
    play: '<path d="M8 5.5v13l11-6.5z"/>',
    pause: '<path d="M8.5 5v14M15.5 5v14"/>',
    file: '<path d="M6.5 3.5h7l4.5 4.5v12a1 1 0 0 1-1 1H6.5a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1zM13.5 3.5V8H18"/>',
    image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4.5 4"/>',
    download: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6.5L20.5 7"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8h.01"/>',
    block: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    news: '<rect x="4" y="4.5" width="16" height="15" rx="2"/><path d="M8 9h8M8 12.5h8M8 16h5"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    shield: '<path d="M12 3.5l7 2.8v5.4c0 4.4-3 7.7-7 8.8-4-1.1-7-4.4-7-8.8V6.3z"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
    gift: '<rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5V20h14v-7.5M12 8.5V20M12 8.5c-1.5-3.5-5-3.5-5-1.2 0 1.6 2.6 1.2 5 1.2zM12 8.5c1.5-3.5 5-3.5 5-1.2 0 1.6-2.6 1.2-5 1.2z"/>',
    wallet: '<rect x="3.5" y="6" width="17" height="13" rx="2.5"/><path d="M3.5 10h17M16 14.5h2"/>',
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'
  };
  M.ic = (name, size = 24) => {
    const s = document.createElement("span");
    s.className = "ic";
    s.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>`;
    return s;
  };
  M.ibtn = (icon, label, onclick, cls = "") => h("button", { type: "button", class: "ibtn " + cls, "aria-label": label, title: label, onclick }, M.ic(icon, 22));

  /* ───────── formats ───────── */
  const pad = n => String(n).padStart(2, "0");
  const hm = d => { d = new Date(d); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  const sameDay = (a, b) => a.toDateString() === b.toDateString();
  M.t = {
    hm,
    list(d) {
      d = new Date(d); const n = new Date();
      if (sameDay(d, n)) return hm(d);
      if ((n - d) / 864e5 < 6) return d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "");
      return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" });
    },
    day(d) {
      d = new Date(d); const n = new Date();
      if (sameDay(d, n)) return "Aujourd’hui";
      if (sameDay(d, new Date(n - 864e5))) return "Hier";
      return d.toLocaleDateString("fr-FR", d.getFullYear() === n.getFullYear() ? { day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" });
    },
    seen(d) {
      d = new Date(d); const n = new Date(), s = (n - d) / 1000;
      if (s < 60) return "vu à l’instant";
      if (s < 3600) return "vu il y a " + Math.floor(s / 60) + " min";
      if (sameDay(d, n)) return "vu à " + hm(d);
      if (sameDay(d, new Date(n - 864e5))) return "vu hier à " + hm(d);
      return "vu le " + d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" });
    },
    dur(s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ":" + pad(s % 60); }
  };
  M.size = b => !b ? "" : b < 1048576 ? Math.max(1, Math.round(b / 1024)) + " Ko" : (b / 1048576).toFixed(1) + " Mo";
  M.hash = s => { let x = 0; for (const c of String(s)) x = (x * 31 + c.codePointAt(0)) >>> 0; return x; };

  /* ───────── avatars ───────── */
  const GRAD = [["#ff885e", "#ff516a"], ["#ffcd6a", "#ffa85c"], ["#82b1ff", "#665fff"], ["#a0de7e", "#54cb68"], ["#53edd6", "#28c9b7"], ["#72d5fd", "#2a9ef1"], ["#e0a2f3", "#d669ed"]];
  const NAMES = ["#e17076", "#faa774", "#a695e7", "#7bc862", "#6ec9cb", "#65aadd", "#ee7aae"];
  M.nameColor = seed => NAMES[M.hash(seed) % NAMES.length];
  const initials = t => {
    const w = String(t || "?").trim().split(/\s+/).filter(Boolean);
    const a = [...(w[0] || "?")][0] || "?", b = w[1] ? [...w[1]][0] : "";
    return (a + b).toUpperCase();
  };
  M.avatar = (e, size = 54) => {
    const a = h("div", { class: "av", style: `--s:${size}px` });
    if (e.type === "saved") { a.classList.add("av-saved"); a.append(M.ic("bookmark", Math.round(size * .5))); return a; }
    if (e.type === "room") { a.classList.add("av-room"); a.append(M.ic("globe", Math.round(size * .55))); return a; }
    const [c1, c2] = GRAD[M.hash(e.seed || e.title || "?") % GRAD.length];
    a.style.background = `linear-gradient(${c1},${c2})`;
    const glyph = e.emoji && [...e.emoji].length <= 2 ? e.emoji : initials(e.title);
    a.append(h("span", { class: "av-t" }, glyph));
    if (e.url) {
      const img = h("img", { src: e.url, alt: "", loading: "lazy", draggable: "false" });
      img.addEventListener("error", () => img.remove());
      a.append(img);
    }
    return a;
  };

  /* ───────── texte enrichi (liens http/https uniquement) ───────── */
  M.rich = text => {
    const f = document.createDocumentFragment();
    const re = /```([\s\S]+?)```|`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|~~([^~\n]+)~~|\|\|([^|\n]+)\|\||\bhttps?:\/\/[^\s<>"']+|(^|[\s(])@([\w.]{2,20})/gi;
    let last = 0, m;
    while ((m = re.exec(text))) {
      let start = m.index, end = start + m[0].length;
      if (m[8] !== undefined) start += m[7].length;
      if (start > last) f.append(text.slice(last, start));
      if (m[1] != null) f.append(h("pre", { class: "fmt-pre" }, h("code", {}, m[1].replace(/^\n/, ""))));
      else if (m[2] != null) f.append(h("code", { class: "fmt-code" }, m[2]));
      else if (m[3] != null) f.append(h("b", {}, m[3]));
      else if (m[4] != null) f.append(h("i", {}, m[4]));
      else if (m[5] != null) f.append(h("s", {}, m[5]));
      else if (m[6] != null) { const sp = h("span", { class: "spoiler" }, m[6]); sp.addEventListener("click", e => { e.stopPropagation(); sp.classList.toggle("on"); }); f.append(sp); }
      else if (m[8] != null) { const pseudo = m[8], a = h("span", { class: "mention", role: "button" }, "@" + pseudo); a.addEventListener("click", e => { e.stopPropagation(); M.openMention(pseudo); }); f.append(a); }
      else {
        let url = m[0];
        const trail = url.match(/[.,;:!?)\]]+$/);
        if (trail) url = url.slice(0, -trail[0].length);
        f.append(h("a", { href: url, target: "_blank", rel: "noopener noreferrer nofollow" }, url));
        end = start + url.length;
      }
      last = end; re.lastIndex = end;
    }
    if (last < text.length) f.append(text.slice(last));
    return f;
  };
  M.openMention = async pseudo => {
    const r = await db.rpc("fv_find_user", { p_pseudo: pseudo });
    const u = (r.data || []).find(x => x.id !== M.me);
    if (u) M.openChat("dm:" + u.id); else if (M.ui) M.ui.toast("Aucun membre « @" + pseudo + " ».");
  };
  M.bigEmoji = t => { const s = (t || "").trim(); return !!s && [...s].length <= 6 && /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|‍|️|\s)+$/u.test(s) && (s.match(/\p{Extended_Pictographic}|\p{Emoji_Presentation}/gu) || []).length <= 3; };

  /* ───────── préférences locales ───────── */
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  M.ls = { get: lsGet, set: lsSet };
  M.draft = {
    get: key => { try { return localStorage.getItem("sx_draft:" + key) || ""; } catch (e) { return ""; } },
    set: (key, text) => { try { text ? localStorage.setItem("sx_draft:" + key, text) : localStorage.removeItem("sx_draft:" + key); } catch (e) {} }
  };

  M.pref = key => M.prefs.get(key) || {};
  const saveLocalPrefs = () => lsSet("sx_prefs_" + M.me, Object.fromEntries(M.prefs));
  M.setPref = async (key, patch) => {
    const cur = { ...M.pref(key), ...patch };
    M.prefs.set(key, cur); saveLocalPrefs(); M.emit("prefs", key);
    if (M.V2) {
      const r = await db.from("chat_prefs").upsert({ user_id: M.me, chat_key: key, pinned: !!cur.pinned, muted: !!cur.muted, archived: !!cur.archived, marked_unread: !!cur.marked_unread, read_at: cur.read_at || null, updated_at: new Date().toISOString() }, { onConflict: "user_id,chat_key" });
      if (r.error) console.warn("Préférences non enregistrées", r.error.message);
    }
  };
  async function loadPrefs() {
    M.prefs = new Map(Object.entries(lsGet("sx_prefs_" + M.me, {})));
    if (!M.V2) return;
    const r = await db.from("chat_prefs").select("chat_key,pinned,muted,archived,marked_unread,read_at").limit(500);
    if (r.error) return;
    M.prefs = new Map((r.data || []).map(p => [p.chat_key, p]));
    saveLocalPrefs();
  }

  /* ───────── profils ───────── */
  M.person = id => M.people.get(id) || { id, pseudo: "Membre" };
  M.loadPeople = async ids => {
    const need = [...new Set(ids)].filter(id => id && !M.people.has(id));
    for (let i = 0; i < need.length; i += 60) {
      const part = need.slice(i, i + 60);
      const r = await db.from("profiles").select("id,pseudo,avatar,avatar_url,bio,status_text").in("id", part);
      const got = new Set();
      for (const p of r.data || []) { M.people.set(p.id, p); got.add(p.id); }
      for (const id of part) if (!got.has(id)) M.people.set(id, { id, pseudo: "Membre", hidden: true });
    }
  };

  /* ───────── liste des discussions ───────── */
  const SP = "id,kind,name,description,owner_id,parent_id,created_at";
  const PLACE = { audio: "🎤 Message vocal", image: "📷 Photo", video: "🎬 Vidéo" };
  M.fileKind = t => /^image\//.test(t || "") ? "image" : /^audio\//.test(t || "") ? "audio" : /^video\//.test(t || "") ? "video" : "file";
  M.placeholder = f => PLACE[M.fileKind(f.type)] || "📎 " + (f.name || "Fichier");
  const previewOf = (text, who) => (who ? who + " : " : "") + (text || "").replace(/\s+/g, " ").slice(0, 120);

  M.dmTitle = c => M.person(c.peerId).pseudo;
  function dmChat(peerId, contact, convId) {
    const p = M.person(peerId), mine = contact?.requester_id === M.me;
    return {
      key: "dm:" + peerId, type: "dm", peerId, convId: convId || null, contact: contact || null,
      rel: contact ? contact.status + (contact.status === "pending" ? (mine ? ":me" : ":them") : "") : "none",
      title: p.pseudo, url: p.avatar_url, emoji: p.avatar, seed: peerId, last: null, unread: 0, at: contact?.updated_at || ""
    };
  }
  const spaceChat = s => ({
    key: "space:" + s.id, type: s.kind, id: s.id, space: s, title: s.name, description: s.description || "", seed: s.id,
    owner: s.owner_id === M.me, last: null, unread: 0, at: s.created_at
  });

  M.loadChats = async () => {
    const me = M.me;
    const [cR, vR, oR, mR, ibR] = await Promise.all([
      db.from("contacts").select(M.V3 ? "id,requester_id,addressee_id,status,message,updated_at,blocked_by" : "id,requester_id,addressee_id,status,message,updated_at").order("updated_at", { ascending: false }).limit(300),
      db.from("dm_conversations").select("id,member_one,member_two").limit(300),
      db.from("spaces").select(SP).eq("owner_id", me).limit(200),
      db.from("space_members").select("space_id").eq("user_id", me).limit(300),
      M.V3 ? db.rpc("sx_inbox") : { error: true }
    ]);
    if (cR.error) throw cR.error;
    // Boîte de réception légère (v3) : un seul petit appel au lieu de centaines de messages
    const inbox = ibR && !ibR.error ? (ibR.data || []) : null;
    const contacts = cR.data || [], convs = vR.data || [];
    const own = oR.data || [], ownIds = new Set(own.map(s => s.id));
    const memIds = (mR.data || []).map(x => x.space_id).filter(id => !ownIds.has(id)).slice(0, 100);
    const spaces = [...own];
    if (memIds.length) spaces.push(...((await db.from("spaces").select(SP).in("id", memIds)).data || []));

    const byPeer = {};
    convs.forEach(c => { byPeer[c.member_one === me ? c.member_two : c.member_one] = c.id; });
    const spaceIds = spaces.filter(s => s.kind !== "community").map(s => s.id).slice(0, 60);
    const [dR, sR, rR, svR] = await Promise.all([
      !inbox && convs.length ? db.from("dm_messages").select("id,conversation_id,sender_id,content,created_at,read_at").order("created_at", { ascending: false }).limit(500) : { data: [] },
      !inbox && spaceIds.length ? db.from("space_messages").select("id,space_id,author_id,content,created_at").in("space_id", spaceIds).order("created_at", { ascending: false }).limit(500) : { data: [] },
      db.from("chat_messages").select("id,author_id,content,created_at").order("created_at", { ascending: false }).limit(inbox ? 15 : 40),
      M.V2 ? db.from("saved_messages").select("id,content,created_at").eq("user_id", me).order("created_at", { ascending: false }).limit(1) : { data: [] }
    ]);

    const dms = dR.data || [], sms = sR.data || [], rms = rR.data || [];
    const peers = contacts.map(c => c.requester_id === me ? c.addressee_id : c.requester_id);
    await M.loadPeople([...peers, ...sms.map(m => m.author_id), ...(inbox || []).map(r => r.last_sender), ...rms.slice(0, 1).map(m => m.author_id), ...spaces.map(s => s.owner_id)].filter(Boolean));

    const chats = new Map(), invites = [];
    if (M.V2) {
      const sv = svR.data?.[0];
      chats.set("saved", { key: "saved", type: "saved", title: "Messages enregistrés", last: sv ? { text: previewOf(sv.content), at: sv.created_at, mine: true } : null, unread: 0, at: sv?.created_at || "" });
    }
    chats.set("room", { key: "room", type: "room", title: "Discussion générale", description: "Le salon ouvert à tous les membres.", last: null, unread: 0, at: "" });

    for (const c of contacts) {
      if (c.status === "pending" && c.addressee_id === me) { invites.push(c); continue; }
      if (c.status !== "accepted" && !(c.status === "pending" && c.requester_id === me)) continue;
      const peer = c.requester_id === me ? c.addressee_id : c.requester_id;
      chats.set("dm:" + peer, dmChat(peer, c, byPeer[peer]));
    }
    const byConv = {}; for (const c of chats.values()) if (c.convId) byConv[c.convId] = c;
    for (const m of dms) {
      const c = byConv[m.conversation_id]; if (!c) continue;
      if (!c.last) { c.last = { text: previewOf(m.content), at: m.created_at, mine: m.sender_id === me, read: !!m.read_at }; c.at = m.created_at; }
      if (m.sender_id !== me && !m.read_at) c.unread++;
    }
    const initRead = [];
    for (const s of spaces) {
      const c = spaceChat(s); chats.set(c.key, c);
      if (s.kind === "community") continue;
      const readAt = M.pref(c.key).read_at;
      if (!readAt) initRead.push(c.key);
      for (const m of sms) {
        if (m.space_id !== s.id) continue;
        if (!c.last) { c.last = { text: previewOf(m.content, m.author_id === me ? "Toi" : (s.kind === "group" ? M.person(m.author_id).pseudo : "")), at: m.created_at, mine: m.author_id === me }; c.at = m.created_at; }
        if (readAt && m.author_id !== me && m.created_at > readAt) c.unread++;
      }
    }
    if (inbox) for (const r of inbox) {
      const c = r.kind === "dm" ? byConv[r.chat_id] : chats.get("space:" + r.chat_id);
      if (!c || !r.last_at) continue;
      const mine = r.last_sender === me;
      c.last = { text: previewOf(r.last_content, c.type === "group" ? (mine ? "Toi" : M.person(r.last_sender).pseudo) : ""), at: r.last_at, mine, read: !!r.last_read };
      c.at = r.last_at; c.unread = r.unread || 0;
    }
    const room = chats.get("room"), roomRead = M.pref("room").read_at;
    if (!roomRead) initRead.push("room");
    for (const m of rms) {
      if (!room.last) { room.last = { text: previewOf(m.content || "📎 Fichier", m.author_id === me ? "Toi" : M.person(m.author_id).pseudo), at: m.created_at, mine: m.author_id === me }; room.at = m.created_at; }
      if (roomRead && m.author_id !== me && m.created_at > roomRead) room.unread++;
    }
    for (const c of chats.values()) if (M.pref(c.key).marked_unread && !c.unread) c.unread = 1;

    // Première visite : l'historique existant n'est pas compté comme « non lu ».
    if (initRead.length) {
      const now = new Date().toISOString();
      initRead.forEach(k => M.prefs.set(k, { ...M.pref(k), read_at: now }));
      saveLocalPrefs();
      if (M.V2) db.from("chat_prefs").upsert(initRead.map(k => ({ user_id: me, chat_key: k, pinned: !!M.pref(k).pinned, muted: !!M.pref(k).muted, archived: !!M.pref(k).archived, read_at: now })), { onConflict: "user_id,chat_key" }).then(() => {});
    }
    M.chats = chats; M.invites = invites;
    M.cache.saveChats();
    M.emit("chats");
    return chats;
  };

  // Ouvre un message privé même sans contact (recherche, profil) : la relation décide de ce qui est permis
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  M.isUuid = s => UUID.test(String(s));
  M.dmChat = async peerId => {
    if (!UUID.test(peerId) || peerId === M.me) return null;
    const key = "dm:" + peerId;
    if (M.chats.has(key)) return M.chats.get(key);
    if (M.temp.has(key)) return M.temp.get(key);
    await M.loadPeople([peerId]);
    const me = M.me;
    const [cR, vR] = await Promise.all([
      db.from("contacts").select(M.V3 ? "id,requester_id,addressee_id,status,message,updated_at,blocked_by" : "id,requester_id,addressee_id,status,message,updated_at").or(`and(requester_id.eq.${me},addressee_id.eq.${peerId}),and(requester_id.eq.${peerId},addressee_id.eq.${me})`).limit(1),
      db.from("dm_conversations").select("id").or(`and(member_one.eq.${me},member_two.eq.${peerId}),and(member_one.eq.${peerId},member_two.eq.${me})`).limit(1)
    ]);
    const c = dmChat(peerId, cR.data?.[0], vR.data?.[0]?.id);
    M.temp.set(key, c);
    return c;
  };

  // Retrouve (ou construit) la discussion d'une clé « dm:… », « space:… », « room » ou « saved »
  M.resolveChat = async key => {
    if (M.chats.has(key)) return M.chats.get(key);
    if (key.startsWith("dm:")) return M.dmChat(key.slice(3));
    if (key.startsWith("space:") && UUID.test(key.slice(6))) {
      if (M.temp.has(key)) return M.temp.get(key);
      const r = await db.from("spaces").select(SP).eq("id", key.slice(6)).maybeSingle();
      if (!r.data) return null;
      await M.loadPeople([r.data.owner_id]);
      const c = spaceChat(r.data); M.temp.set(key, c);
      return c;
    }
    return null;
  };

  /* ───────── messages ───────── */
  const SCOPE ={ dm: "dm", group: "space", channel: "space", community: "space", room: "room", saved: "saved" };
  M.scopeOf = chat => SCOPE[chat.type];
  const EXTRA = ",reply_to,edited_at,fwd_from,file_path,file_name,file_type,file_size,duration";
  const COLS = {
    dm: () => "id,conversation_id,sender_id,content,created_at,read_at" + (M.V2 ? EXTRA : "") + (M.V3 ? ",gift_id" : ""),
    space: () => "id,space_id,author_id,content,created_at" + (M.V2 ? EXTRA : ""),
    room: () => "id,author_id,content,created_at,reply_to,file_path,file_name,file_type,file_size" + (M.V2 ? ",edited_at" : ""),
    saved: () => "id,user_id,content,created_at" + EXTRA
  };
  const norm = (scope, r) => ({
    id: r.id, scope, author: r.sender_id || r.author_id || r.user_id, at: r.created_at, text: r.content || "",
    replyTo: r.reply_to || null, edited: r.edited_at || null, fwd: r.fwd_from || null, read: !!r.read_at,
    file: r.file_path ? { path: r.file_path, name: r.file_name || "Fichier", type: r.file_type || "", size: r.file_size || 0, dur: r.duration || 0, bucket: scope === "room" ? "chat-files" : "msg-files" } : null,
    gift: r.gift_id || null, rx: []
  });
  const source = chat => {
    const scope = M.scopeOf(chat);
    if (scope === "dm") return chat.convId ? db.from("dm_messages").select(COLS.dm()).eq("conversation_id", chat.convId) : null;
    if (scope === "space") return db.from("space_messages").select(COLS.space()).eq("space_id", chat.id);
    if (scope === "room") return db.from("chat_messages").select(COLS.room());
    return db.from("saved_messages").select(COLS.saved()).eq("user_id", M.me);
  };

  async function decorate(chat, msgs) {
    if (!msgs.length) return msgs;
    const scope = M.scopeOf(chat);
    await M.loadPeople(msgs.map(m => m.author));
    if (!M.V2 || scope === "saved") return msgs;
    const ids = msgs.map(m => m.id);
    const [rx, hid] = await Promise.all([
      db.from("message_reactions").select("message_id,user_id,emoji").eq("scope", scope).in("message_id", ids),
      db.from("message_hides").select("message_id").eq("scope", scope).in("message_id", ids)
    ]);
    const hidden = new Set((hid.data || []).map(x => x.message_id)), by = {};
    for (const r of rx.data || []) ((by[r.message_id] ||= {})[r.emoji] ||= []).push(r.user_id);
    return msgs.filter(m => !hidden.has(m.id)).map(m => {
      m.rx = Object.entries(by[m.id] || {}).map(([emoji, users]) => ({ emoji, n: users.length, mine: users.includes(M.me) })).sort((a, b) => b.n - a.n);
      return m;
    });
  }

  M.fetchMessages = async (chat, { before = null, limit = 60 } = {}) => {
    let q = source(chat);
    if (!q) return { msgs: [], more: false };
    q = q.order("created_at", { ascending: false }).limit(limit);
    if (before) q = q.lt("created_at", before);
    const r = await q;
    if (r.error) throw r.error;
    const raw = (r.data || []).reverse().map(x => norm(M.scopeOf(chat), x));
    return { msgs: await decorate(chat, raw), more: (r.data || []).length === limit };
  };

  M.fetchPins = async chat => {
    const scope = M.scopeOf(chat), cid = chat.type === "dm" ? chat.convId : chat.id;
    if (!M.V2 || !cid || !["dm", "space"].includes(scope)) return [];
    const r = await db.from("message_pins").select("message_id,pinned_at").eq("scope", scope).eq("chat_id", cid).order("pinned_at", { ascending: false }).limit(20);
    return (r.data || []).map(x => x.message_id);
  };

  M.fetchOne = async (chat, id) => {
    let q = source(chat); if (!q) return null;
    const r = await q.eq("id", id).maybeSingle();
    if (!r.data) return null;
    return (await decorate(chat, [norm(M.scopeOf(chat), r.data)]))[0] || null;
  };

  async function ensureConv(chat) {
    const me = M.me, other = chat.peerId;
    const row = me < other ? { member_one: me, member_two: other } : { member_one: other, member_two: me };
    const r = await db.from("dm_conversations").insert(row).select("id").single();
    if (!r.error) return r.data.id;
    const f = await db.from("dm_conversations").select("id").or(`and(member_one.eq.${me},member_two.eq.${other}),and(member_one.eq.${other},member_two.eq.${me})`).limit(1);
    if (f.data?.[0]) return f.data[0].id;
    throw r.error;
  }
  const extra = ({ replyTo, fwd, file }) => {
    const o = {};
    if (replyTo) o.reply_to = replyTo;
    if (fwd) o.fwd_from = String(fwd).slice(0, 60);
    if (file) Object.assign(o, { file_path: file.path, file_name: String(file.name).slice(0, 120), file_type: file.type, file_size: file.size, duration: file.dur ? Math.round(file.dur) : null });
    return o;
  };
  M.send = async (chat, { text = "", replyTo = null, file = null, fwd = null }) => {
    const me = M.me, scope = M.scopeOf(chat), t = text.trim();
    const content = t || (file ? (scope === "room" ? "" : M.placeholder(file)) : "");
    if (!content && !file) throw new Error("Message vide");
    const ex = extra({ replyTo, fwd, file });
    let q;
    if (scope === "dm") {
      if (M.V3 && chat.rel !== "accepted") {   // discussions ouvertes : la première écriture crée le contact
        const r0 = await db.rpc("fv_invite", { p_to: chat.peerId, p_msg: "" });
        if (r0.error) throw r0.error;
        chat.rel = "accepted";
      }
      chat.convId ||= await ensureConv(chat);
      q = db.from("dm_messages").insert({ conversation_id: chat.convId, sender_id: me, content, ...(M.V2 ? ex : {}) }).select(COLS.dm());
    } else if (scope === "space") {
      q = db.from("space_messages").insert({ space_id: chat.id, author_id: me, content, ...(M.V2 ? ex : {}) }).select(COLS.space());
    } else if (scope === "room") {
      const r = {}; if (replyTo) r.reply_to = replyTo;
      if (file) Object.assign(r, { file_path: file.path, file_name: String(file.name).slice(0, 100), file_type: file.type, file_size: file.size });
      q = db.from("chat_messages").insert({ author_id: me, content, ...r }).select(COLS.room());
    } else {
      q = db.from("saved_messages").insert({ user_id: me, content, ...ex }).select(COLS.saved());
    }
    const r = await q.single();
    if (r.error) throw r.error;
    return norm(scope, r.data);
  };

  M.edit = async (msg, text) => { const r = await db.rpc("sx_edit_message", { p_scope: msg.scope, p_id: msg.id, p_content: text }); if (r.error) throw r.error; };
  M.remove = async (msg, everyone = true) => {
    if (M.V2) { const r = await db.rpc("sx_delete_message", { p_scope: msg.scope, p_id: msg.id, p_everyone: everyone }); if (r.error) throw r.error; }
    else {
      const table = msg.scope === "space" ? "space_messages" : msg.scope === "room" ? "chat_messages" : null;
      if (!table) throw new Error("Suppression indisponible.");
      const r = await db.from(table).delete().eq("id", msg.id); if (r.error) throw r.error;
    }
    if (everyone && msg.file && msg.author === M.me) db.storage.from(msg.file.bucket).remove([msg.file.path]).then(() => {});
  };
  M.react = async (msg, emoji) => { const r = await db.rpc("sx_react", { p_scope: msg.scope, p_id: msg.id, p_emoji: emoji }); if (r.error) throw r.error; };
  M.pin = async (msg, on) => { const r = await db.rpc("sx_pin", { p_scope: msg.scope, p_id: msg.id, p_on: on }); if (r.error) throw r.error; };

  M.markRead = async chat => {
    const iso = new Date().toISOString();
    if (chat.type === "dm") {
      if (chat.convId && chat.unread) await db.from("dm_messages").update({ read_at: iso }).eq("conversation_id", chat.convId).neq("sender_id", M.me).is("read_at", null);
      if (M.pref(chat.key).marked_unread) M.setPref(chat.key, { marked_unread: false });
    } else if (chat.type !== "community") {
      await M.setPref(chat.key, { read_at: iso, marked_unread: false });
    }
    chat.unread = 0;
    M.emit("chats");
  };

  /* ───────── fichiers ───────── */
  const MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", pdf: "application/pdf", txt: "text/plain", zip: "application/zip", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", mp3: "audio/mpeg", ogg: "audio/ogg", m4a: "audio/mp4", wav: "audio/wav", weba: "audio/webm", mp4: "video/mp4", mov: "video/quicktime", webmv: "video/webm" };
  M.extOf = n => (String(n).split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
  M.mimeOf = f => (f.type && f.type.split(";")[0]) || MIME[M.extOf(f.name)] || "";
  M.allowedFile = f => { const t = M.mimeOf(f); return Object.values(MIME).includes(t); };
  M.maxSize = f => ["image", "video"].includes(M.fileKind(M.mimeOf(f))) ? 25 * 1048576 : 10 * 1048576;

  M.shrink = async file => {
    if (!/^image\/(jpeg|png|webp)$/.test(M.mimeOf(file))) return file;
    try {
      const bmp = await createImageBitmap(file), s = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas"); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, "image/jpeg", .82));
      if (blob) return new File([blob], file.name.replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg" });
    } catch (e) {}
    return file;
  };
  M.upload = async (chat, file, dur = 0) => {
    const bucket = chat.type === "room" ? "chat-files" : "msg-files", type = M.mimeOf(file);
    const ext = M.extOf(file.name) || "bin", path = `${M.me}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const up = await db.storage.from(bucket).upload(path, file, { contentType: type, upsert: false });
    if (up.error) throw up.error;
    return { path, name: file.name || "fichier." + ext, type, size: file.size, dur, bucket };
  };
  const urls = new Map();
  M.fileUrl = async (file, download) => {
    const k = file.bucket + "/" + file.path + (download ? "#d" : "");
    const hit = urls.get(k);
    if (hit && hit.exp > Date.now()) return hit.url;
    const r = await db.storage.from(file.bucket).createSignedUrl(file.path, 3600, download ? { download: file.name || true } : undefined);
    if (r.error) throw r.error;
    urls.set(k, { url: r.data.signedUrl, exp: Date.now() + 3000 * 1000 });
    return r.data.signedUrl;
  };

  /* ───────── présence, saisie, dernière connexion ───────── */
  const seenCache = new Map();
  M.lastSeen = async peerId => {
    if (!M.V2) return null;
    const c = seenCache.get(peerId);
    if (c && c.exp > Date.now()) return c.v;
    const r = await db.rpc("sx_last_seen", { p_user: peerId });
    const v = r.error ? null : r.data;
    seenCache.set(peerId, { v, exp: Date.now() + 60000 });
    return v;
  };

  let tyCh = null, tyTopic = "", tyLast = 0;
  const typers = new Map();
  M.typingTopic = chat => chat.type === "dm" ? "dm-" + [M.me, chat.peerId].sort().join("-") : chat.type === "room" ? "room" : chat.type === "saved" ? "" : "sp-" + chat.id;
  M.watchTyping = chat => {
    const topic = chat ? M.typingTopic(chat) : "";
    if (topic === tyTopic) return;
    if (tyCh) { db.removeChannel(tyCh); tyCh = null; }
    typers.clear(); tyTopic = topic; M.emit("typing");
    if (!topic) return;
    tyCh = db.channel("sx-ty-" + topic, { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (!payload?.uid || payload.uid === M.me) return;
        typers.set(payload.uid, Date.now() + 5000); M.emit("typing");
        setTimeout(() => M.emit("typing"), 5100);
      }).subscribe();
  };
  M.sendTyping = () => {
    if (!tyCh || Date.now() - tyLast < 3000) return;
    tyLast = Date.now();
    tyCh.send({ type: "broadcast", event: "typing", payload: { uid: M.me } }).catch(() => {});
  };
  M.typingNow = () => [...typers].filter(([, t]) => t > Date.now()).map(([id]) => id);

  /* ───────── temps réel (chaque table sur son propre canal : une erreur n'en bloque pas d'autres) ───────── */
  M.startRealtime = () => {
    const watch = (name, table) => db.channel(name).on("postgres_changes", { event: "*", schema: "public", table }, () => M.emit("rt", table)).subscribe();
    // Tables déjà suivies par les anciennes pages ; celles de la migration v2 seulement si elle est passée.
    // Dans tous les cas, une relecture régulière (6 s / 15 s) prend le relais si le temps réel est indisponible.
    watch("sx-rt-dm", "dm_messages"); watch("sx-rt-room", "chat_messages");
    if (M.V2) { watch("sx-rt-space", "space_messages"); watch("sx-rt-rx", "message_reactions"); watch("sx-rt-pin", "message_pins"); }
    const pc = db.channel("sx-presence", { config: { presence: { key: M.me } } });
    pc.on("presence", { event: "sync" }, () => { M.online = new Set(Object.keys(pc.presenceState())); M.emit("presence"); });
    pc.subscribe(s => { if (s === "SUBSCRIBED" && !M.ghost) pc.track({ at: Date.now() }).catch(() => {}); });
    if (M.V2 && !M.ghost) {
      const touch = () => { if (!document.hidden) db.rpc("sx_touch").then(() => {}); };
      touch(); setInterval(touch, 60000);
    }
  };

  /* ───────── thème ───────── */
  M.theme = {
    get: () => lsGet("sx_theme", matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"),
    set(t) { lsSet("sx_theme", t); M.theme.apply(); },
    toggle() { M.theme.set(M.theme.get() === "dark" ? "light" : "dark"); },
    apply() {
      const t = M.theme.get();
      document.documentElement.dataset.theme = t;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "dark" ? "#17212b" : "#ffffff");
      M.emit("theme", t);
    }
  };

  /* ───────── réseau, économie de données, cache local ───────── */
  M.net = { online: navigator.onLine };
  const conn = () => navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  M.slow = () => { const c = conn(); return !!c && (!!c.saveData || /(^|-)2g$/.test(c.effectiveType || "")); };
  M.dataSaver = () => { const v = lsGet("sx_saver", "auto"); return v === "on" || (v === "auto" && M.slow()); };
  M.pollMs = base => M.slow() ? base * 3 : base;
  addEventListener("online", () => { M.net.online = true; M.emit("net"); M.flushOutbox(); });
  addEventListener("offline", () => { M.net.online = false; M.emit("net"); });
  conn()?.addEventListener?.("change", () => M.emit("net"));

  M.cache = {
    saveChats() { lsSet("sx_cc_" + M.me, { chats: [...M.chats.values()], invites: M.invites }); },
    loadChats() {
      const d = lsGet("sx_cc_" + M.me, null);
      if (!d || !Array.isArray(d.chats)) return false;
      M.chats = new Map(d.chats.map(c => [c.key, c])); M.invites = d.invites || [];
      return true;
    },
    saveMsgs(chat, msgs) {
      lsSet("sx_cm_" + M.me + "_" + chat.key, msgs.filter(m => !m.pending).slice(-40));
      let idx = lsGet("sx_cmi_" + M.me, []);
      idx = [chat.key, ...idx.filter(k => k !== chat.key)];
      for (const old of idx.slice(15)) { try { localStorage.removeItem("sx_cm_" + M.me + "_" + old); } catch (e) {} }
      lsSet("sx_cmi_" + M.me, idx.slice(0, 15));
    },
    loadMsgs: chat => lsGet("sx_cm_" + M.me + "_" + chat.key, null),
    clear() { try { Object.keys(localStorage).filter(k => /^sx_c(c|m|mi)_/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) {} }
  };

  /* ───────── file d'envoi : les messages partent même avec une connexion qui coupe ───────── */
  M.outbox = [];
  const saveOb = () => lsSet("sx_ob_" + M.me, M.outbox);
  const isNet = e => !navigator.onLine || e instanceof TypeError || /failed to fetch|network|load failed|timeout|fetch/i.test(String(e?.message || e));
  M.queue = (chat, { text, replyTo = null }) => {
    const it = { tmp: "tmp-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), key: chat.key, text, replyTo, at: new Date().toISOString(), error: null };
    M.outbox.push(it); saveOb(); M.emit("outbox"); M.flushOutbox();
    return it;
  };
  M.pendingFor = key => M.outbox.filter(i => i.key === key);
  M.dropPending = tmp => { M.outbox = M.outbox.filter(i => i.tmp !== tmp); saveOb(); M.emit("outbox"); };
  M.retryPending = tmp => { const it = M.outbox.find(i => i.tmp === tmp); if (it) { it.error = null; saveOb(); M.emit("outbox"); M.flushOutbox(); } };
  let flushing = false;
  M.flushOutbox = async () => {
    if (flushing || !M.me || !navigator.onLine || !M.outbox.length) return;
    flushing = true; let progressed = false;
    try {
      for (const it of [...M.outbox]) {
        if (it.error) continue;
        const chat = await M.resolveChat(it.key).catch(() => null);
        if (!chat) { it.error = "Discussion introuvable."; continue; }
        try { const msg = await M.send(chat, { text: it.text, replyTo: it.replyTo }); M.emit("delivered", { key: it.key, msg }); M.outbox = M.outbox.filter(x => x !== it); progressed = true; }
        catch (e) { if (isNet(e)) break; it.error = e.message || "Envoi impossible."; }
      }
    } finally { flushing = false; saveOb(); M.emit("outbox"); if (progressed) M.emit("sent"); }
  };

  /* ───────── dossiers, cadeaux, portefeuille, apparence ───────── */
  M.folders = [];
  M.loadFolders = async () => {
    if (!M.V3) return;
    const r = await db.from("chat_folders").select("id,name,chat_keys,position").order("position").limit(30);
    if (!r.error) { M.folders = r.data || []; M.emit("folders"); }
  };
  M.saveFolder = async f => {
    const row = { name: f.name.trim().slice(0, 24), chat_keys: f.chat_keys.slice(0, 300) };
    const r = f.id ? await db.from("chat_folders").update(row).eq("id", f.id) : await db.from("chat_folders").insert({ ...row, user_id: M.me, position: M.folders.length });
    if (r.error) throw r.error;
    await M.loadFolders();
  };
  M.deleteFolder = async id => { const r = await db.from("chat_folders").delete().eq("id", id); if (r.error) throw r.error; await M.loadFolders(); };

  M.gifts = new Map();
  M.loadGifts = async () => {
    if (M.gifts.size || !M.V3) return;
    const r = await db.from("ux_gifts").select("id,name,emoji,price_ux,category").order("sort");
    (r.data || []).forEach(g => M.gifts.set(g.id, g));
  };
  M.balance = async () => { const r = await db.rpc("sx_wallet"); if (r.error) throw r.error; return Number(r.data); };
  M.eur = cents => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(cents / 100);

  const ACC = { bleu: null, violet: ["#a78bfa", "#7c3aed"], rose: ["#fb7185", "#e11d48"], vert: ["#34d399", "#059669"], or: ["#fbbf24", "#d97706"] };
  M.ACCENTS = Object.keys(ACC);
  M.look = {
    get: () => ({ accent: lsGet("sx_m_accent", "bleu"), size: lsGet("sx_m_size", 1), wall: lsGet("sx_m_wall", "pattern") }),
    apply() {
      const l = M.look.get(), r = document.documentElement.style, a = ACC[l.accent];
      if (a) { r.setProperty("--accent", a[0]); r.setProperty("--btn", a[1]); r.setProperty("--link", a[0]); }
      else ["--accent", "--btn", "--link"].forEach(p => r.removeProperty(p));
      r.setProperty("--fs", String(l.size));
      document.documentElement.dataset.wall = l.wall;
    },
    set(k, v) { lsSet("sx_m_" + k, v); M.look.apply(); }
  };

  /* ───────── démarrage de la session ───────── */
  M.init = async () => {
    const { data } = await db.auth.getSession();
    if (!data.session) { location.replace("login.html?next=" + encodeURIComponent("app.html" + location.search + location.hash)); return false; }
    M.me = data.session.user.id;
    const [pR, ping] = await Promise.all([
      db.from("profiles").select("id,pseudo,avatar,avatar_url,bio,status_text,ghost_mode").eq("id", M.me).maybeSingle(),
      db.rpc("sx_ping")
    ]);
    M.V2 = !ping.error && Number(ping.data) >= 2;
    M.V3 = !ping.error && Number(ping.data) >= 3;
    const p = pR.data || {};
    M.meName = p.pseudo || data.session.user.user_metadata?.pseudo || "moi";
    M.ghost = !!p.ghost_mode;
    M.people.set(M.me, { id: M.me, pseudo: M.meName, avatar: p.avatar, avatar_url: p.avatar_url, bio: p.bio, status_text: p.status_text });
    await loadPrefs();
    M.outbox = lsGet("sx_ob_" + M.me, []);
    return true;
  };

  let busy = false;
  M.refreshChats = async () => {
    if (busy) return; busy = true;
    try { await M.loadChats(); } catch (e) { console.warn("Liste indisponible", e.message || e); } finally { busy = false; }
  };
})();
