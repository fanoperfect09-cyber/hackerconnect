# Notifications et appels hors du site (Push)

Le site enregistre déjà ton téléphone. Il manquait l'envoi : rien ne transformait une ligne de la table
`notifications` en vraie notification. Cette mise en place ajoute ce maillon.

```
nouvelle ligne dans notifications ──► déclencheur SQL ──► fonction send-push ──► Google / Apple / Mozilla ──► ton téléphone
(message, invitation, appel entrant)                       (signe avec la clé VAPID)                         (sw.js affiche)
```

Un appel entrant est déjà une notification (`fv_call_start` l'insère) : il sonne donc par le même chemin,
avec vibration longue et une notification qui reste affichée jusqu'au clic.

## Mise en place (une seule fois)

### 1. Créer les clés VAPID

Sur ton ordinateur (ou Termux sur Android) :

```
npx web-push generate-vapid-keys
```

Tu obtiens une clé **publique** et une clé **privée**. Ne publie jamais la privée.

### 2. Vérifier la clé publique déjà utilisée par le site

Dans Supabase > SQL Editor :

```sql
select public.fv_vapid_public();
```

- Si le résultat est exactement la clé publique de l'étape 1, passe à l'étape 3.
- Sinon, remplace-la (les téléphones se réabonnent seuls à la prochaine visite) :

```sql
create or replace function public.fv_vapid_public() returns text
language sql stable as $$ select 'COLLE_ICI_LA_CLE_PUBLIQUE'::text $$;
grant execute on function public.fv_vapid_public() to authenticated;
```

Si tu possèdes déjà un couple de clés qui fonctionnait avant, garde-le : utilise sa clé privée à l'étape 4.

### 3. Exécuter les scripts SQL

Dans SQL Editor, dans cet ordre (le premier est peut-être déjà appliqué, il est sans danger) :

1. `supabase/migrations/20261208_messages_traduction_appels.sql`
2. `supabase/migrations/20261208120000_push_envoi.sql`

### 4. Déployer la fonction et ses secrets

Avec la CLI Supabase, depuis le dossier du projet :

```
supabase functions deploy send-push --no-verify-jwt
supabase functions deploy translate
supabase secrets set PUSH_WEBHOOK_SECRET="UN_LONG_TEXTE_ALEATOIRE" \
  VAPID_PUBLIC_KEY="clé publique" VAPID_PRIVATE_KEY="clé privée" \
  VAPID_SUBJECT="mailto:ton-adresse@exemple.com"
```

`--no-verify-jwt` est voulu : la base appelle la fonction avec le secret `x-push-secret`, pas avec une session.
Sans la CLI : Supabase > Edge Functions > Deploy a new function, nom `send-push`, colle `supabase/functions/send-push/index.ts`,
désactive « Verify JWT », puis ajoute les 4 secrets dans Edge Functions > Secrets.

### 5. Relier la base à la fonction

```sql
update public.fv_push_config
set url = 'https://fxprwvmhloiabgvrmoqu.supabase.co/functions/v1/send-push',
    secret = 'LE_MEME_TEXTE_QUE_PUSH_WEBHOOK_SECRET'
where id = 1;
```

### 6. Redéployer le site sur Vercel

Le service worker passe en version `sociax-v2`. Il se met à jour tout seul à la prochaine ouverture.

## Test

1. Sur le téléphone, ouvre Sociax connecté, touche la 🔔 puis **Activer les notifications Push** et accepte.
2. **Ferme complètement** Sociax (retire-le des applications récentes) et verrouille l'écran.
3. Depuis le SQL Editor, envoie-toi une notification (remplace l'identifiant par le tien, visible dans Authentication > Users) :

```sql
insert into public.notifications (recipient_id, type, title, body, url)
values ('TON-UUID', 'message', 'Test Sociax', 'Si tu lis ceci, le Push marche.', '/index.html');
```

4. Pour un appel : demande à un contact accepté de t'appeler (les deux doivent avoir activé les appels dans l'onglet Appels).

## Si rien n'arrive

| Constat | Cause probable |
| --- | --- |
| `select count(*) from push_subscriptions;` renvoie 0 | Le bouton d'activation n'a pas été touché, ou la permission est refusée dans les réglages du téléphone. |
| La ligne existe mais aucun push | Regarde Edge Functions > send-push > Logs. `401` : secrets différents entre l'étape 4 et l'étape 5. `500 Clés VAPID manquantes` : secrets non enregistrés. |
| Logs sans aucun appel | `fv_push_config` n'a pas d'url/secret, ou l'extension `pg_net` n'est pas activée (Database > Extensions). |
| Réponse du fournisseur 403 / 401 | La clé publique de `fv_vapid_public()` ne correspond pas à la clé privée enregistrée. Refais l'étape 2. |
| Ça marche, sauf les messages privés | Les messages privés ne créent pas de ligne dans `notifications` : il faut un déclencheur côté base pour `dm_messages`, `chat_messages`, etc. |

## Limites à connaître

- **iPhone / iPad** : Apple n'envoie les notifications qu'aux sites ajoutés à l'écran d'accueil (Partager > Sur l'écran d'accueil), iOS 16.4 minimum.
- **Android** : certains constructeurs (Xiaomi, Tecno, Infinix, etc.) tuent les applications en arrière-plan. Réglage à faire dans Paramètres > Batterie > Sociax > « Pas de restriction ».
- **Appels** : le serveur TURN manque encore (`calls.js`). Un appel peut sonner puis échouer à se connecter sur certains réseaux mobiles. Un service TURN (Metered, Twilio, Cloudflare) règle ça.
