/* Sociax : vérification d'âge et traduction, partagées par toutes les pages. */
(() => {
  const db = window.supabase.createClient("https://fxprwvmhloiabgvrmoqu.supabase.co", "sb_publishable_z8ZvDDTvzNm4YSY_b7LucA_lWeZdnep");
  const LANGS = { fr: "Français", en: "English", es: "Español", pt: "Português", ar: "العربية", de: "Deutsch" };
  const done = new Map();
  let queue = [], timer = null;

  const style = document.createElement("style");
  style.textContent = `.sx-tr{display:block;background:none!important;border:0!important;padding:2px 0!important;margin:0;font-size:11px!important;color:#8ea3b8!important;cursor:pointer;font-weight:500!important;text-align:left}
  .sx-modal{position:fixed;inset:0;z-index:100010;display:grid;place-items:center;padding:20px;background:rgba(14,22,33,.92)}
  .sx-modal>div{max-width:360px;width:100%;background:#17212b;border:1px solid rgba(127,145,164,.25);border-radius:22px;padding:22px;color:#f5f5f5}
  .sx-modal input,.sx-modal button{width:100%;box-sizing:border-box;margin-top:10px;padding:12px;border-radius:12px;font:inherit}
  .sx-modal button{border:0;background:linear-gradient(120deg,#6ab3f3,#3d84c6);color:#ffffff;font-weight:800;cursor:pointer}`;
  document.head.appendChild(style);

  const ready = (async () => {
    const { data } = await db.auth.getSession();
    if (!data.session) return null;
    const me = data.session.user.id;
    const p = await db.from("profiles").select("translate_to").eq("id", me).maybeSingle();
    return { me, lang: p.data?.translate_to || null };
  })();

  function show(job, text) {
    const { node, original, lang } = job;
    if (!node.isConnected || !text || text.trim() === original.trim()) return;
    node.textContent = text;
    node.dir = lang === "ar" ? "rtl" : "auto";
    const b = document.createElement("button");
    b.type = "button"; b.className = "sx-tr"; b.textContent = "Traduit automatiquement · voir l'original";
    let translated = true;
    b.onclick = e => {
      e.preventDefault(); e.stopPropagation();
      translated = !translated;
      node.textContent = translated ? text : original;
      b.textContent = translated ? "Traduit automatiquement · voir l'original" : "Voir la traduction";
    };
    node.after(b);
  }

  async function flush() {
    timer = null;
    const jobs = queue; queue = [];
    const groups = {};
    for (const j of jobs) (groups[j.kind + "|" + j.lang] ||= []).push(j);
    for (const list of Object.values(groups)) {
      for (let i = 0; i < list.length; i += 20) {
        const part = list.slice(i, i + 20);
        const { data, error } = await db.functions.invoke("translate", { body: { kind: part[0].kind, target: part[0].lang, ids: part.map(j => j.id) } });
        if (error) { console.warn("Traduction indisponible", error); return; }
        for (const j of part) {
          const t = data?.translations?.[j.id];
          if (t) { done.set(j.key, t); show(j, t); }
        }
      }
    }
  }

  async function translate(kind, id, node, original) {
    const s = await ready;
    if (!s?.lang || !original?.trim()) return;
    const job = { kind, id, node, original, lang: s.lang, key: kind + id + s.lang };
    if (done.has(job.key)) { queueMicrotask(() => show(job, done.get(job.key))); return; }
    queue.push(job);
    timer ||= setTimeout(flush, 200);
  }

  async function setLang(lang) {
    const s = await ready;
    if (!s) return;
    const r = await db.from("profiles").update({ translate_to: lang || null }).eq("id", s.me);
    if (r.error) throw r.error;
    location.reload();
  }

  async function languagePicker(container) {
    const s = await ready;
    if (!s || !container) return;
    const sel = document.createElement("select");
    sel.setAttribute("aria-label", "Traduire les messages en");
    sel.style.cssText = "width:100%;padding:11px;border-radius:12px;margin:4px 0 10px";
    sel.append(new Option("🌐 Traduction désactivée", ""));
    for (const [k, v] of Object.entries(LANGS)) sel.append(new Option("🌐 Traduire en " + v, k));
    sel.value = s.lang || "";
    sel.onchange = () => setLang(sel.value).catch(() => alert("Impossible d'enregistrer la langue."));
    container.append(sel);
  }

  // Date de naissance : demandée une fois, jamais affichée.
  async function ageGate() {
    const s = await ready;
    if (!s) return;
    const r = await db.from("user_private_settings").select("user_id").eq("user_id", s.me).maybeSingle();
    if (r.error || r.data) return;
    const m = document.createElement("div");
    m.className = "sx-modal";
    m.innerHTML = '<div><b>Ta date de naissance</b><p>Elle reste privée, sert à protéger les mineurs et ne peut plus être modifiée ensuite.</p><input type="date" aria-label="Date de naissance"><button type="button">Valider</button><p role="status"></p></div>';
    document.body.appendChild(m);
    const input = m.querySelector("input"), status = m.querySelector("[role=status]");
    m.querySelector("button").onclick = async () => {
      if (!input.value) { status.textContent = "Choisis ta date de naissance."; return; }
      const limit = new Date(); limit.setFullYear(limit.getFullYear() - 15);
      if (new Date(input.value) > limit) { status.textContent = "Sociax est réservé aux 15 ans et plus."; setTimeout(async () => { await db.auth.signOut(); location.href = "/index.html"; }, 2500); return; }
      const x = await db.from("user_private_settings").insert({ user_id: s.me, birth_date: input.value });
      if (x.error) { status.textContent = "Enregistrement impossible. Vérifie la date."; return; }
      location.reload();
    };
  }

  // Compte désactivé : proposé à la reconnexion.
  async function reactivateGate() {
    const s = await ready;
    if (!s) return;
    const r = await db.from("profiles").select("deactivated_at").eq("id", s.me).maybeSingle();
    if (r.error || !r.data?.deactivated_at) return;
    const m = document.createElement("div");
    m.className = "sx-modal";
    m.innerHTML = '<div><b>Ton compte est désactivé</b><p>Il est masqué pour les autres membres. Tu veux le réactiver ?</p><button type="button" data-a="on">Réactiver mon compte</button><button type="button" data-a="off" style="background:none;border:1px solid rgba(127,145,164,.35);color:#f5f5f5">Me déconnecter</button><p role="status"></p></div>';
    document.body.appendChild(m);
    const status = m.querySelector("[role=status]");
    m.querySelector("[data-a=on]").onclick = async () => {
      const x = await db.rpc("sx_reactivate_account");
      if (x.error) { status.textContent = "Réactivation impossible."; return; }
      location.reload();
    };
    m.querySelector("[data-a=off]").onclick = async () => { await db.auth.signOut(); location.href = "/login.html"; };
  }

  // Couleur d'accent choisie dans Paramètres (stockée sur cet appareil).
  const ACCENTS = { violet: ["#A78BFA", "#7C3AED"], rose: ["#FB7185", "#E11D48"], or: ["#FBBF24", "#F59E0B"], vert: ["#34D399", "#10B981"] };
  function applyAccent() {
    let k = "cyan";
    try { k = localStorage.getItem("sx_accent") || "cyan"; } catch (e) {}
    let tag = document.getElementById("sx-accent");
    if (!ACCENTS[k]) { tag?.remove(); return; }
    const [a, b] = ACCENTS[k];
    tag ||= Object.assign(document.createElement("style"), { id: "sx-accent" });
    tag.textContent = `:root{--sx-cyan:${a};--sx-cyan-2:${a};--sx-grad:linear-gradient(120deg,${a},${b});--g:linear-gradient(120deg,${a},${b});--green:${a};--gold:${a};--sx-glow:0 0 18px ${a}73}`;
    document.head.appendChild(tag);
  }
  applyAccent();

  window.SX = { db, ready, translate, languagePicker, applyAccent };
  if (!location.pathname.endsWith("login.html")) ageGate();
  if (!location.pathname.endsWith("login.html")) reactivateGate();
})();

/* Sociax : protection des contenus. Dissuade la copie et le partage ; un site web ne peut pas bloquer les captures. */
(() => {
  if (!window.SX) return;
  const field = t => t instanceof Element && t.closest("input,textarea,select,[contenteditable=true]");

  const style = document.createElement("style");
  style.textContent = `body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
  input,textarea,[contenteditable=true]{-webkit-user-select:text;user-select:text}
  img,video{-webkit-user-drag:none;-webkit-touch-callout:none}
  button[aria-label="Partager"]{display:none!important}
  .sx-mark{position:fixed;inset:0;z-index:100000;pointer-events:none;background-repeat:repeat}
  @media print{body{display:none!important}}`;
  document.head.appendChild(style);

  for (const type of ["contextmenu", "copy", "cut", "dragstart"]) {
    document.addEventListener(type, e => { if (!field(e.target)) e.preventDefault(); }, true);
  }

  // Vidéos : pas de bouton de téléchargement ni de fenêtre flottante.
  const lock = () => document.querySelectorAll("video:not([controlslist])").forEach(v => {
    v.setAttribute("controlslist", "nodownload noremoteplayback");
    v.setAttribute("disablepictureinpicture", "");
  });
  new MutationObserver(lock).observe(document.documentElement, { childList: true, subtree: true });
  lock();

  // Filigrane : le pseudo de la personne qui regarde apparaît sur ses captures.
  SX.ready.then(async s => {
    if (!s) return;
    const r = await SX.db.from("profiles").select("pseudo").eq("id", s.me).maybeSingle();
    const label = `@${r.data?.pseudo || s.me.slice(0, 8)} · ${new Date().toLocaleDateString("fr-FR")}`
      .replace(/[<>&"']/g, "");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="190"><text x="130" y="95" text-anchor="middle" transform="rotate(-28 130 95)" font-family="sans-serif" font-size="14" fill="#8ea3b8" fill-opacity="0.13">${label}</text></svg>`;
    const mark = document.createElement("div");
    mark.className = "sx-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    document.body.appendChild(mark);
  }).catch(() => {});
})();
