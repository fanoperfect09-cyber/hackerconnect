/* Sociax : appels vocaux et vidéo (WebRTC direct entre les deux membres). */
(() => {
  if (!window.SX) return;
  const db = window.SX.db;
  // Sans serveur TURN, certains réseaux mobiles bloquent l'appel : l'ajouter ici.
  // Serveur relais (TURN) fourni par la fonction « turn-credentials » ; à défaut, STUN public seulement.
  const STUN = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
  let iceCache = null;
  const getIce = async () => {
    if (iceCache && iceCache.exp > Date.now()) return iceCache.v;
    try {
      const r = await Promise.race([db.functions.invoke("turn-credentials"), new Promise((_, no) => setTimeout(no, 2500))]);
      const list = r && r.data && r.data.iceServers;
      if (list && list.length) { iceCache = { v: list, exp: Date.now() + 50 * 60000 }; return list; }
    } catch (e) { /* STUN seul */ }
    return STUN;
  };
  let me = null, current = null;
  const seen = new Set();

  const style = document.createElement("style");
  style.textContent = `#sx-call{position:fixed;inset:0;z-index:100020;background:#0e1621;color:#f5f5f5;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:20px;text-align:center}
  #sx-call .remote{width:100%;max-width:640px;max-height:62vh;border-radius:20px;background:#17212b}
  #sx-call .local{position:absolute;right:14px;top:14px;width:104px;border-radius:14px;transform:scaleX(-1)}
  #sx-call.audio video{width:1px;height:1px;opacity:0;position:absolute}
  #sx-call div.btns{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
  #sx-call button{border:0;border-radius:999px;padding:14px 20px;font:inherit;font-weight:800;cursor:pointer;background:#2b5278;color:#f5f5f5}
  #sx-call button.end{background:#e5484d}#sx-call button.ok{background:#22c55e;color:#04150a}
  #sx-call.mini{inset:auto;right:12px;bottom:84px;width:176px;padding:8px;gap:6px;border-radius:16px;background:#17212b;box-shadow:0 8px 30px rgba(0,0,0,.5);cursor:grab;touch-action:none;justify-content:flex-start;max-width:90vw}
  #sx-call.mini h2{font-size:13px;margin:0}#sx-call.mini p{font-size:12px;margin:0}
  #sx-call.mini .remote{max-height:98px;border-radius:10px}#sx-call.mini .local{display:none}
  #sx-call.mini div.btns{gap:6px}#sx-call.mini button{padding:8px 10px;font-size:12px}`;
  document.head.appendChild(style);

  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
  const btn = (label, cls, fn) => { const b = el("button", cls, label); b.type = "button"; b.onclick = fn; return b; };

  function screen(title, video) {
    const box = el("div", video ? "" : "audio"); box.id = "sx-call"; box.setAttribute("role", "dialog");
    const remote = el("video", "remote"), local = el("video", "local");
    remote.autoplay = local.autoplay = true; remote.playsInline = local.playsInline = true; local.muted = true;
    const name = el("h2", "", title), status = el("p", "", ""), buttons = el("div", "btns");
    box.append(remote, local, name, status, buttons);
    document.body.appendChild(box);
    // Mini-fenêtre : on la déplace avec le doigt ou la souris
    let drag = null;
    box.addEventListener("pointerdown", e => { if (!box.classList.contains("mini") || e.target.closest("button")) return; const r = box.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; box.setPointerCapture(e.pointerId); });
    box.addEventListener("pointermove", e => { if (!drag) return; box.style.left = Math.max(0, Math.min(innerWidth - box.offsetWidth, e.clientX - drag.dx)) + "px"; box.style.top = Math.max(0, Math.min(innerHeight - box.offsetHeight, e.clientY - drag.dy)) + "px"; box.style.right = "auto"; box.style.bottom = "auto"; });
    box.addEventListener("pointerup", () => { drag = null; });
    return { box, remote, local, status, buttons };
  }

  function stop(message, notify = true) {
    const c = current;
    if (!c) return;
    current = null;
    clearInterval(c.poll); clearTimeout(c.timeout);
    c.stream?.getTracks().forEach(t => t.stop());
    c.pc?.close();
    if (notify && c.id) db.rpc("fv_call_end", { p_id: c.id }).then(() => {});
    if (!message) { c.ui.box.remove(); return; }
    c.ui.box.classList.remove("mini"); c.ui.box.style.cssText = "";
    c.ui.status.textContent = message;
    c.ui.buttons.replaceChildren(btn("Fermer", "", () => c.ui.box.remove()));
  }

  async function connect(c, video) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Ce navigateur ne permet pas les appels.");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: video ? { facingMode: "user" } : false });
    if (current !== c) { stream.getTracks().forEach(t => t.stop()); throw new Error("annulé"); }
    c.stream = stream;
    if (video) c.ui.local.srcObject = stream; else c.ui.local.remove();
    const pc = c.pc = new RTCPeerConnection({ iceServers: await getIce() });
    stream.getTracks().forEach(t => pc.addTrack(t, stream));
    pc.ontrack = e => { c.ui.remote.srcObject = e.streams[0]; c.ui.remote.play().catch(() => {}); };
    pc.onconnectionstatechange = () => {
      if (current !== c) return;
      if (pc.connectionState === "connected") c.ui.status.textContent = "En communication";
      if (pc.connectionState === "failed") stop("Connexion impossible sur ce réseau. Essaie en Wi-Fi.");
    };
    return pc;
  }

  // On attend la collecte des adresses réseau avant d'envoyer l'offre ou la réponse.
  const gathered = pc => new Promise(res => {
    if (pc.iceGatheringState === "complete") return res();
    const t = setTimeout(res, 3000);
    pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); res(); } });
  });

  function controls(c, video) {
    const toggle = (kind, on, off) => {
      const b = btn(on, "", () => {
        const track = c.stream?.getTracks().find(t => t.kind === kind);
        if (!track) return;
        track.enabled = !track.enabled;
        b.textContent = track.enabled ? on : off;
      });
      return b;
    };
    const size = btn("⤡ Réduire", "", () => { const mini = c.ui.box.classList.toggle("mini"); if (!mini) c.ui.box.style.cssText = ""; size.textContent = mini ? "⤢ Agrandir" : "⤡ Réduire"; });
    c.ui.buttons.replaceChildren(toggle("audio", "🎙 Micro", "🔇 Micro coupé"), ...(video ? [toggle("video", "📷 Caméra", "🚫 Caméra coupée")] : []), size, btn("Raccrocher", "end", () => stop()));
  }

  function watch(c) {
    c.poll = setInterval(async () => {
      if (!c.id || current !== c) return;
      const { data } = await db.from("calls").select("status,answer").eq("id", c.id).maybeSingle();
      if (current !== c || !data) return;
      if (data.status === "declined") stop("Appel refusé.", false);
      else if (data.status === "ended" || data.status === "missed") stop("Appel terminé.", false);
      else if (c.outgoing && data.answer && !c.answered) {
        c.answered = true; clearTimeout(c.timeout);
        c.ui.status.textContent = "Connexion…";
        try { await c.pc.setRemoteDescription({ type: "answer", sdp: data.answer }); }
        catch (e) { stop("Connexion impossible."); }
      }
    }, 1500);
  }

  async function start(userId, name, video) {
    if (current) return;
    document.getElementById("sx-call")?.remove();
    const c = current = { outgoing: true, ui: screen((video ? "🎥 " : "📞 ") + name, video) };
    controls(c, video);
    c.ui.status.textContent = "Préparation…";
    try {
      const pc = await connect(c, video);
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      if (current !== c) return;
      const r = await db.rpc("fv_call_start", { p_to: userId, p_video: video, p_offer: pc.localDescription.sdp });
      if (r.error) throw r.error;
      if (current !== c) { db.rpc("fv_call_end", { p_id: r.data }).then(() => {}); return; }
      c.id = r.data; seen.add(c.id);
      c.ui.status.textContent = "Ça sonne…";
      c.timeout = setTimeout(() => stop("Pas de réponse."), 45000);
      watch(c);
    } catch (e) {
      if (current === c) stop(e.name === "NotAllowedError" ? "Autorise le micro" + (video ? " et la caméra" : "") + " pour appeler." : e.message);
    }
  }

  async function incoming(call) {
    if (current || seen.has(call.id) || call.status !== "ringing") return;
    seen.add(call.id);
    const p = await db.from("profiles").select("pseudo").eq("id", call.caller_id).maybeSingle();
    if (current) return;
    document.getElementById("sx-call")?.remove();
    const video = call.video;
    const c = current = { id: call.id, ui: screen((video ? "🎥 " : "📞 ") + (p.data?.pseudo || "Membre"), video) };
    c.ui.status.textContent = video ? "Appel vidéo entrant" : "Appel vocal entrant";
    navigator.vibrate?.([400, 200, 400]);
    c.ui.buttons.replaceChildren(
      btn("Accepter", "ok", async () => {
        clearTimeout(c.timeout);
        controls(c, video);
        c.ui.status.textContent = "Connexion…";
        try {
          const pc = await connect(c, video);
          await pc.setRemoteDescription({ type: "offer", sdp: call.offer });
          await pc.setLocalDescription(await pc.createAnswer());
          await gathered(pc);
          if (current !== c) return;
          const r = await db.rpc("fv_call_answer", { p_id: call.id, p_answer: pc.localDescription.sdp });
          if (r.error) throw r.error;
        } catch (e) {
          if (current === c) stop(e.name === "NotAllowedError" ? "Autorise le micro" + (video ? " et la caméra" : "") + " pour répondre." : e.message);
        }
      }),
      btn("Refuser", "end", () => stop())
    );
    c.timeout = setTimeout(() => stop("Appel manqué.", false), 45000);
    watch(c);
  }

  async function check() {
    if (current) return;
    const since = new Date(Date.now() - 120000).toISOString();
    const { data } = await db.from("calls").select("id,caller_id,video,status,offer,created_at").eq("callee_id", me).eq("status", "ringing").gt("created_at", since).order("created_at", { ascending: false }).limit(1);
    if (data?.[0]) incoming(data[0]);
  }

  addEventListener("beforeunload", e => { if (current?.stream) e.preventDefault(); });
  addEventListener("pagehide", () => stop());

  window.SX.call = start;
  window.SX.ready.then(s => {
    if (!s) return;
    me = s.me;
    getIce();   // précharge les identifiants du serveur relais pour que l'appel démarre vite
    db.channel("sx-calls").on("postgres_changes", { event: "INSERT", schema: "public", table: "calls", filter: "callee_id=eq." + me }, check).subscribe();
    check();
    setInterval(check, 4000);
  });
})();
