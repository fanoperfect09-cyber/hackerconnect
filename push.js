/* Sociax : notifications Push sans interface (plus de cloche). Utilisé par les réglages et la messagerie. */
(() => {
  "use strict";
  const b64 = s => {
    const raw = atob((s + "=".repeat((4 - s.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  };
  const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

  // La clé publique vient du serveur : elle correspond toujours à celle qui signe les envois.
  async function sync(reg) {
    const db = window.SX.db;
    const { data: key, error } = await db.rpc("fv_vapid_public");
    if (error || !key) throw new Error("Clé de notification indisponible. Réessaie plus tard.");
    const wanted = b64(key);
    let sub = await reg.pushManager.getSubscription();
    const used = sub && sub.options && sub.options.applicationServerKey;
    if (used && new Uint8Array(used).join() !== wanted.join()) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
    const j = sub.toJSON();
    if (!j.keys || !j.keys.p256dh || !j.keys.auth) throw new Error("Les clés de l'abonnement Push sont manquantes.");
    const r = await db.rpc("fv_push_save", { p_endpoint: sub.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_ua: navigator.userAgent });
    if (r.error) throw r.error;
  }

  window.SXPush = {
    supported,
    // Demande l'autorisation puis enregistre cet appareil.
    async enable() {
      if (!supported()) throw new Error("Ton navigateur ne prend pas en charge les notifications Push.");
      const p = await Notification.requestPermission();
      if (p !== "granted") throw new Error(p === "denied" ? "Autorisation refusée. Active les notifications dans les réglages du navigateur." : "Autorisation non accordée.");
      await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await sync(await navigator.serviceWorker.ready);
    },
    // Si déjà autorisé : garde l'abonnement à jour, sans rien demander.
    async refresh() {
      if (!supported() || Notification.permission !== "granted") return;
      const reg = await navigator.serviceWorker.getRegistration("/");
      if (reg) await sync(reg);
    }
  };
})();
