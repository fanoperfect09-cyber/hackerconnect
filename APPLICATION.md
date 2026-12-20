# Sociax : de site web à application Android / iPhone

Le site est conçu pour devenir une application **sans réécriture** : même code, même base Supabase.
On l'emballe avec [Capacitor](https://capacitorjs.com). Le fichier `msg/platform.js` est déjà le pont entre le site et l'application
(bouton retour Android, notifications natives, partage, retour tactile, barre d'état).

## Ce qui est déjà prêt
- `package.json`, `capacitor.config.json` (identifiant `app.sociax.messenger`, à changer si besoin avant la publication).
- `scripts/build-www.mjs` : fabrique le dossier `www/` (écran de démarrage = messagerie, le fil devient `feed.html`).
- Zones sûres des téléphones (encoche), mode hors connexion, cache local, file d'envoi, économie de données.
- Table `device_tokens` et fonction `sx_device_register` : l'application y enregistre le jeton Push de l'appareil.
- Dans l'application, **l'achat de UX est masqué** (voir « Règles des boutiques »).

## Étapes (une seule fois)
Prérequis : Node.js ; Android Studio (Android) ; un Mac avec Xcode (iPhone). Comptes développeur : Google Play (25 $ une fois),
Apple Developer (99 $/an).

```powershell
npm install
npm run app:add:android      # crée le dossier android/
npm run app:android          # synchronise et ouvre Android Studio
```
iPhone (sur Mac) : `npm run app:add:ios` puis `npm run app:ios`.

À chaque évolution du site : `npm run app:sync`.

## Icône et écran de démarrage
Prépare une image carrée 1024×1024 (`resources/icon.png`) et une image 2732×2732 (`resources/splash.png`), puis :
`npx @capacitor/assets generate`.

## Notifications Push natives (étape suivante)
Le Push du site fonctionne déjà (VAPID). Pour l'application :
1. Créer un projet Firebase ; ajouter l'app Android (`app.sociax.messenger`) ; placer `google-services.json` dans `android/app/`.
2. iPhone : créer une clé APNs (Apple Developer) et la déposer dans Firebase.
3. Écrire une fonction serveur d'envoi FCM qui lit `device_tokens` (même principe que `send-push`). Les jetons arrivent déjà dans la table.

## Ordinateur (Windows / Mac / Linux)
Le dossier `www/` peut être emballé avec Tauri ou Electron. L'application web s'installe aussi telle quelle (PWA) depuis le navigateur.

## Règles des boutiques (important)
- Apple et Google exigent leur **paiement intégré** pour les biens numériques (monnaie virtuelle, cadeaux) vendus *dans* l'application,
  avec une commission d'environ 15 à 30 %. C'est pourquoi l'achat de UX par Stripe est **masqué dans les applications** : on achète sur le site,
  le solde apparaît dans l'application. Pour vendre dans l'application, il faudra ajouter les achats intégrés (StoreKit / Play Billing).
- Une application avec messages entre utilisateurs doit proposer : signalement, blocage (déjà présent), politique de confidentialité et de modération.
- Les comptes de mineurs : conserver la séparation adultes / mineurs (déjà appliquée par `fv_invite`).
