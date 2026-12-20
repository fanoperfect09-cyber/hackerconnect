# Sociax

Réseau social d'amitié et d'échange linguistique autour des passions : messagerie, fil, groupes, communautés et chaînes.

## Structure

- **Messagerie** : `app.html` (page d'accueil de l'application installée). Trois panneaux : liste des discussions (dossiers, recherche, archives), conversation, informations. Code dans `msg/` :
  - `platform.js` pont site/application · `core.js` données Supabase, cache, file d'envoi, temps réel · `ui.js` menus, fenêtres · `list.js` liste et dossiers · `thread.js` conversation · `panels.js` menu latéral, contacts, appels, infos · `extras.js` portefeuille UX, cadeaux, paramètres, invitations · `boot.js` démarrage · `messenger.css` thèmes.
  - Adresses : `app.html#dm:<id membre>`, `#space:<id>`, `#room`, `#saved`. Les anciennes pages `messages.html`, `chat.html` et `groupes.html` ne font que rediriger (les notifications déjà enregistrées pointent vers elles).
- Autres pages : `index.html` (fil), `login.html`, `members.html`, `profile.html`, `settings.html`, `admin.html`.
- Scripts communs : `common.js` (client Supabase, âge, traduction), `calls.js` (appels), `push.js` (notifications Push), `mobile-nav.js` (barre du bas des pages hors messagerie). Style commun : `sociax.css`.
- PWA : `manifest.webmanifest`, `sw.js` (hors connexion et Push), `offline.html`.
- `supabase/migrations/` : scripts SQL à exécuter dans l'ordre des noms (SQL Editor).
- `supabase/functions/translate` : traduction des messages. `supabase/functions/send-push` : notifications Push.
- `supabase/sociax_feed.sql` : ancien script du fil, conservé pour l'historique (remplacé par les migrations).

## Mise en route

1. Exécuter les fichiers de `supabase/migrations/` dans l'ordre, **dont `20261220_messagerie_v2.sql`** (voir ci-dessous).
2. Déployer les deux fonctions et configurer le Push : voir [NOTIFICATIONS.md](NOTIFICATIONS.md).
3. Déployer le site sur Vercel (aucune étape de build : fichiers statiques).

## Messagerie v2 (`20261220_messagerie_v2.sql`)

Script additif et rejouable : aucune donnée n'est supprimée. Tant qu'il n'est pas exécuté, la messagerie fonctionne en **mode simple** (discussions, groupes, chaînes, salon, envoi, réponses dans le salon, traduction, appels). Une fois exécuté (la fonction `sx_ping()` répond 2), elle active :

| Nouveauté | Où dans la base |
|---|---|
| Réponses, transfert, modification (48 h), suppression pour moi / pour tous | colonnes `reply_to`, `edited_at`, `fwd_from` ; fonctions `sx_edit_message`, `sx_delete_message` ; table `message_hides` |
| Réactions (une par personne et par message) | table `message_reactions`, fonction `sx_react` |
| Messages épinglés | table `message_pins`, fonction `sx_pin` |
| Messages enregistrés | table `saved_messages` |
| Photos, documents et messages vocaux dans les discussions et groupes | colonnes `file_*`, `duration` ; bucket privé `msg-files` ; fonction `sx_can_read_file` |
| Épingler, couper le son, archiver, marquer lu (synchronisés entre appareils) | table `chat_prefs` |
| « En ligne » / « vu à… » (contacts seulement, jamais en mode fantôme) | colonne `profiles.last_seen_at`, fonctions `sx_touch`, `sx_last_seen` |

Sécurité : toutes les nouvelles tables ont les règles RLS activées ; la lecture d'une réaction, d'une épingle ou d'un fichier passe par `sx_can_read_message` / `sx_can_read_file`, qui reprennent les règles de visibilité des discussions, groupes et chaînes. Un déclencheur refuse qu'une réponse vise un message d'une autre discussion ou qu'un fichier provienne du dossier d'une autre personne.

## Messagerie v3 (`20261221_ouvert_ux_cadeaux.sql`)

Installation de tout le SQL d'un coup : **`supabase/INSTALL_TOUT.sql`** (consignes pour l'IA ou la personne qui l'exécute : `supabase/LISEZ-MOI-IA.md`).

- **Discussions ouvertes** : plus de validation d'invitation ; on peut écrire à n'importe qui **de la même tranche d'âge** (adulte/mineur restent séparés). Blocage / déblocage (`sx_block`).
- **Monnaie UX** : portefeuille, journal non modifiable, 4 paquets en euros, 12 cadeaux (tables `ux_*`). Les achats passent par Stripe (`ux-checkout`, `ux-webhook`) et sont réservés aux adultes. Sans clé Stripe, tout fonctionne sauf l'encaissement.
- **Dossiers personnalisés**, **recherche dans les messages**, **liens d'invitation** et gestion de groupe (modifier, retirer), **confidentialité de la dernière connexion**.
- **Faible connexion** : `sx_inbox()` (liste en un seul petit appel), cache local, démarrage hors ligne (service worker), messages mis en file d'attente et renvoyés au retour du réseau, économie de données (photos à la demande), sondages plus espacés.
- **Appels** : serveur relais TURN (`turn-credentials`) et mini-fenêtre flottante.
- **Push** : `send-push` respecte la sourdine. La cloche de notifications a été retirée (`push.js` active le Push depuis les réglages).
- **Application** : voir [APPLICATION.md](APPLICATION.md).

## Protection des contenus

`common.js` désactive volontairement la copie et affiche un filigrane au nom de la personne connectée. La messagerie n'ajoute donc pas d'action « Copier le texte » ; le transfert reste possible à l'intérieur de Sociax, avec la mention de l'auteur d'origine.
