# Consignes pour l'IA (ou la personne) qui exécute le SQL de Sociax

Objectif : installer la messagerie v2 + v3 sur la base Supabase de Sociax, puis déployer les fonctions serveur.
Ne modifie rien d'autre. Aucune donnée n'est supprimée par ces scripts.

## 1. Avant de commencer
- Si possible, travaille d'abord sur une **copie / un projet de test**, puis rejoue sur la production.
- Fais une sauvegarde (Database → Backups) ou au minimum un export des tables `contacts`, `dm_messages`, `space_messages`.

## 2. Exécuter le SQL
Exécute **`supabase/INSTALL_TOUT.sql`** en une seule fois (c'est la concaténation, dans l'ordre, de
`migrations/20261220_messagerie_v2.sql` puis `migrations/20261221_ouvert_ux_cadeaux.sql`).
Les deux scripts commencent par une vérification des prérequis et s'arrêtent avec un message clair s'il manque quelque chose.

Hypothèses à vérifier si une erreur apparaît :
1. Les colonnes `id` de `profiles`, `dm_conversations`, `dm_messages`, `spaces`, `space_messages`, `chat_messages` sont de type **uuid**.
2. Les fonctions `fv_age_band(uuid)`, `fv_can_see(uuid)`, `fv_is_contact(uuid, uuid)`, `hc_is_admin()` existent (migrations antérieures).
3. `public.contacts.status` accepte la valeur **`'blocked'`** et **`'accepted'`** à l'insertion (si une contrainte CHECK l'interdit, l'élargir).
4. Aucun déclencheur ne force `contacts.status = 'pending'` à l'insertion (la nouvelle `fv_invite` insère directement `'accepted'`).
5. `space_members` a au minimum les colonnes `space_id` et `user_id` (les autres doivent avoir une valeur par défaut).

## 3. Vérifier
```sql
select public.sx_ping();                                   -- 3
select count(*) from public.ux_packs;                       -- 4
select count(*) from public.ux_gifts;                       -- 12
select bucket_id from storage.objects limit 0;              -- (juste pour vérifier l'accès au stockage)
select id, public, file_size_limit from storage.buckets where id = 'msg-files';
```
Test fonctionnel (connecté comme un utilisateur) : `select public.sx_wallet();` renvoie 0, puis
`select public.sx_inbox();` renvoie ses discussions.

## 4. Fonctions serveur (Edge Functions) — dossier `supabase/functions`
| Fonction | Déploiement | Secrets |
|---|---|---|
| `send-push` (mise à jour : respecte la sourdine) | `supabase functions deploy send-push --no-verify-jwt` | déjà en place (voir NOTIFICATIONS.md) |
| `ux-checkout` | `supabase functions deploy ux-checkout` | `STRIPE_SECRET_KEY`, `SITE_URL` |
| `ux-webhook` | `supabase functions deploy ux-webhook --no-verify-jwt` | `STRIPE_WEBHOOK_SECRET` |
| `turn-credentials` | `supabase functions deploy turn-credentials` | `CF_TURN_KEY_ID`, `CF_TURN_API_TOKEN` (optionnels : sans eux, STUN seul) |

Les clés Stripe et Cloudflare sont fournies par le propriétaire du site : **ne jamais les écrire dans un fichier du dépôt**
(`supabase secrets set NOM=valeur`). Tant que `STRIPE_SECRET_KEY` est absent, `ux-checkout` répond « paiement pas encore configuré » :
tout le reste (cadeaux avec des UX offerts via `sx_admin_grant`) fonctionne.

Point de terminaison Stripe : URL de `ux-webhook`, événements `checkout.session.completed` et `checkout.session.async_payment_succeeded`.

## 5. Offrir des UX de test (administrateur)
```sql
-- se connecter comme administrateur, puis :
select public.sx_admin_grant('<id du membre>'::uuid, 500, 'Test');
```

## 6. Retour en arrière (si nécessaire)
Les scripts sont additifs. Pour désactiver les nouveautés côté application sans rien supprimer :
`create or replace function public.sx_ping() returns int language sql stable as $$ select 2 $$;` (mode v2)
ou `select 1` (mode simple). Pour rétablir l'ancienne validation d'invitations, ré-exécuter la fonction `fv_invite` de
`20261208_messages_traduction_appels.sql`.
