// Prépare le dossier « www » que Capacitor embarque dans l'application Android / iPhone.
// Le site web, lui, n'a besoin d'aucune étape de build (fichiers statiques tels quels).
// Dans l'application : l'écran de démarrage est la messagerie ; le fil d'actualité devient feed.html.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "www");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const KEEP = /\.(html|js|css|svg|png|webmanifest)$/;
const SKIP = new Set(["node_modules", "www", "dist", "android", "ios", "supabase", "scripts", ".git", "sociax-correctifs.patch", "index.ts"]);
const TEXT = new Set([".html", ".js", ".css", ".webmanifest"]);

function copy(dir, rel = "") {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) || name.startsWith(".")) continue;
    const src = join(dir, name), dst = join(out, rel, rel === "" && name === "index.html" ? "feed.html" : name);
    if (statSync(src).isDirectory()) { mkdirSync(dst, { recursive: true }); copy(src, join(rel, name)); continue; }
    if (!KEEP.test(name) || /^(package|capacitor\.config)/.test(name)) continue;
    if (TEXT.has(extname(name))) {
      let t = readFileSync(src, "utf8");
      t = t.replace(/index\.html/g, "feed.html");            // le fil d'actualité garde sa place sous un autre nom
      if (name === "manifest.webmanifest") t = t.replace('"start_url": "/feed.html"', '"start_url": "/app.html"');
      writeFileSync(dst, t);
    } else cpSync(src, dst);
  }
}
copy(root);
// Les anciennes pages de messagerie restent de simples redirections ; l'accueil de l'application est la messagerie.
writeFileSync(join(out, "index.html"), '<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script>location.replace("app.html")</script>');
console.log("www prêt :", out);
