import { createClient } from "jsr:@supabase/supabase-js@2";

const LANGS = ["fr", "en", "es", "pt", "ar", "de"];
const TABLES: Record<string, string> = { dm: "dm_messages", chat: "chat_messages", space: "space_messages", post: "posts" };
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// MyMemory limite chaque requête à 500 octets : on découpe le texte.
function chunks(text: string): string[] {
  const out: string[] = [];
  let cur = "";
  const size = (s: string) => new TextEncoder().encode(s).length;
  for (const word of text.split(/(\s+)/)) {
    if (size(cur + word) > 450 && cur) { out.push(cur); cur = ""; }
    for (const ch of word) {
      if (size(cur + ch) > 450) { out.push(cur); cur = ""; }
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}

// Fournisseur remplaçable : DeepL si la clé est définie, sinon MyMemory (gratuit).
async function translate(text: string, target: string): Promise<string> {
  const key = Deno.env.get("DEEPL_API_KEY");
  if (key) {
    const host = key.endsWith(":fx") ? "api-free.deepl.com" : "api.deepl.com";
    const r = await fetch(`https://${host}/v2/translate`, {
      method: "POST",
      headers: { Authorization: `DeepL-Auth-Key ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text: [text], target_lang: target.toUpperCase() === "PT" ? "PT-PT" : target.toUpperCase() === "EN" ? "EN-GB" : target.toUpperCase() }),
    });
    if (!r.ok) throw new Error("DeepL " + r.status);
    return (await r.json()).translations[0].text;
  }
  const email = Deno.env.get("MYMEMORY_EMAIL");
  const parts: string[] = [];
  for (const part of chunks(text)) {
    if (!part.trim()) { parts.push(part); continue; }
    const q = new URLSearchParams({ q: part, langpair: `Autodetect|${target}` });
    if (email) q.set("de", email);
    const r = await fetch("https://api.mymemory.translated.net/get?" + q);
    const d = await r.json();
    const result = String(d?.responseData?.translatedText ?? "");
    if (/DISTINCT LANGUAGES/i.test(result)) { parts.push(part); continue; }
    if (Number(d?.responseStatus) !== 200 || !result || /MYMEMORY WARNING/i.test(result)) throw new Error("MyMemory " + d?.responseStatus);
    parts.push(result);
  }
  return parts.join(" ");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode refusée" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") ?? "";
  // Les textes sont lus avec les droits du membre : la RLS s'applique.
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: userData } = await asUser.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
  const user = userData?.user;
  if (!user) return json({ error: "Connexion requise" }, 401);

  const body = await req.json().catch(() => null);
  const table = TABLES[body?.kind];
  const target = body?.target;
  const ids = Array.isArray(body?.ids) ? body.ids.slice(0, 20) : [];
  if (!table || !LANGS.includes(target) || !ids.length) return json({ error: "Demande invalide" }, 400);

  const { data: rows, error } = await asUser.from(table).select("id,content").in("id", ids);
  if (error) return json({ error: "Lecture impossible" }, 400);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const translations: Record<string, string> = {};
  for (const row of rows ?? []) {
    const text = String(row.content ?? "").trim().slice(0, 4000);
    if (!text) continue;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    const hash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
    const cached = await admin.from("fv_translations").select("translated").eq("hash", hash).eq("target", target).maybeSingle();
    if (cached.data) { translations[row.id] = cached.data.translated; continue; }
    const quota = await admin.rpc("fv_translation_quota", { p_user: user.id, p_chars: text.length });
    if (quota.data !== true) return json({ translations, limit: true });
    try {
      const result = await translate(text, target);
      translations[row.id] = result;
      await admin.from("fv_translations").upsert({ hash, target, translated: result });
    } catch (e) {
      console.error(String(e));
    }
  }
  return json({ translations });
});
