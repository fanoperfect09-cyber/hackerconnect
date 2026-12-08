# Sociax

Réseau social d'amitié et d'échange linguistique autour des passions : fil, messages privés, groupes, communautés et chaînes.

## Structure

- Pages : `index.html` (fil), `login.html`, `members.html`, `profile.html`, `messages.html`, `groupes.html`, `chat.html`, `admin.html`.
- Scripts communs : `common.js` (client Supabase, âge, traduction), `calls.js` (appels), `notifications.js`, `mobile-nav.js`.
- PWA : `manifest.webmanifest`, `sw.js` (hors connexion et Push), `offline.html`.
- `supabase/migrations/` : scripts SQL à exécuter dans l'ordre des noms (SQL Editor).
- `supabase/functions/translate` : traduction des messages. `supabase/functions/send-push` : notifications Push.
- `supabase/sociax_feed.sql` : ancien script du fil, conservé pour l'historique (remplacé par les migrations).

## Mise en route

1. Exécuter les fichiers de `supabase/migrations/` dans l'ordre.
2. Déployer les deux fonctions et configurer le Push : voir [NOTIFICATIONS.md](NOTIFICATIONS.md).
3. Déployer le site sur Vercel (aucune étape de build : fichiers statiques).
