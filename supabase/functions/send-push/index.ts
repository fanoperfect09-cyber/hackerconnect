// Sociax : envoie une notification Push au téléphone du destinataire, site fermé compris.
// Appelée par la base (déclencheur sur la table notifications) avec l'en-tête x-push-secret.
// Déploiement : supabase functions deploy send-push --no-verify-jwt
// Secrets requis : PUSH_WEBHOOK_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (et VAPID_SUBJECT en option).
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Comparaison à durée constante pour ne pas deviner le secret par chronométrage.
function same(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

// Seuls les liens internes du site sont acceptés.
function safeUrl(value: unknown): string {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/") && !v.startsWith("//") ? v.slice(0, 300) : "/index.html";
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Méthode refusée" }, 405);

  const secret = Deno.env.get("PUSH_WEBHOOK_SECRET");
  if (!secret || !same(req.headers.get("x-push-secret") ?? "", secret)) return json({ error: "Non autorisé" }, 401);

  const pub = Deno.env.get("VAPID_PUBLIC_KEY");
  const priv = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!pub || !priv) return json({ error: "Clés VAPID manquantes" }, 500);
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") ?? "https://sociax-delta.vercel.app", pub, priv);

  const rec = (await req.json().catch(() => null))?.record;
  if (!rec || typeof rec.recipient_id !== "string" || !UUID.test(rec.recipient_id)) return json({ error: "Demande invalide" }, 400);
  if (rec.actor_id && rec.actor_id === rec.recipient_id) return json({ sent: 0, skipped: "self" });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Un appel entrant est une notification dont entity_id est un appel encore en train de sonner.
  let call: { id: string; video: boolean } | null = null;
  if (typeof rec.entity_id === "string" && UUID.test(rec.entity_id)) {
    const { data } = await admin.from("calls").select("id,video,status")
      .eq("id", rec.entity_id).eq("callee_id", rec.recipient_id).maybeSingle();
    if (data?.status === "ringing") call = { id: data.id, video: !!data.video };
  }

  const { data: subs, error } = await admin.from("push_subscriptions")
    .select("id,endpoint,p256dh,auth").eq("user_id", rec.recipient_id).limit(10);
  if (error) return json({ error: "Lecture des abonnements impossible" }, 500);
  if (!subs?.length) return json({ sent: 0, skipped: "no-subscription" });

  const payload = JSON.stringify({
    title: String(rec.title ?? "Sociax").slice(0, 120),
    body: String(rec.body ?? "").slice(0, 240),
    url: safeUrl(rec.url),
    tag: call ? `call-${call.id}` : `n-${rec.id ?? crypto.randomUUID()}`,
    kind: call ? "call" : "default",
    video: !!call?.video,
  });
  // Appel : valable 45 s seulement (inutile de sonner après). Urgence haute : réveille un téléphone en veille.
  const options = { TTL: call ? 45 : 86400, urgency: "high" as const };

  const dead: string[] = [];
  let sent = 0, failed = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, options);
      sent++;
    } catch (e) {
      failed++;
      const code = (e as { statusCode?: number })?.statusCode;
      if (code === 404 || code === 410) dead.push(s.id); // abonnement expiré : on le nettoie
      else console.error("Push refusé", code, String((e as Error)?.message ?? e).slice(0, 200));
    }
  }));
  if (dead.length) await admin.from("push_subscriptions").delete().in("id", dead);

  return json({ sent, failed, cleaned: dead.length, call: !!call });
});
