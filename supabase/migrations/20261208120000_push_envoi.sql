-- Sociax : envoi des notifications Push, même quand le site ou l'application est fermé.
-- Appels entrants compris. À exécuter UNE fois (SQL Editor). Ne supprime aucune donnée utile.
-- Après ce script : suivre NOTIFICATIONS.md (fonction send-push, clés VAPID, ligne fv_push_config).

create extension if not exists pg_net with schema extensions;

-- 1) Abonnements des téléphones / navigateurs ---------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.push_subscriptions add column if not exists user_agent text;
alter table public.push_subscriptions add column if not exists created_at timestamptz not null default now();
alter table public.push_subscriptions add column if not exists updated_at timestamptz not null default now();

-- Un même appareil = un seul abonnement (on garde une ligne par endpoint)
delete from public.push_subscriptions a using public.push_subscriptions b
  where a.endpoint = b.endpoint and a.ctid < b.ctid;
create unique index if not exists push_subscriptions_endpoint_key on public.push_subscriptions (endpoint);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon;
drop policy if exists sociax_push_read_own on public.push_subscriptions;
drop policy if exists sociax_push_delete_own on public.push_subscriptions;
create policy sociax_push_read_own on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy sociax_push_delete_own on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- Enregistrement d'un appareil. Si l'appareil change de compte, l'abonnement suit le compte connecté
-- (avant, il restait attaché à l'ancien compte et les notifications partaient à la mauvaise personne).
create or replace function public.fv_push_save(p_endpoint text, p_p256dh text, p_auth text, p_ua text default '')
returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Connexion requise'; end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'Abonnement invalide';
  end if;
  insert into public.push_subscriptions as s (user_id, endpoint, p256dh, auth, user_agent)
  values (me, p_endpoint, p_p256dh, p_auth, left(coalesce(p_ua, ''), 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, updated_at = now();
  -- 10 appareils maximum par membre
  delete from public.push_subscriptions
  where user_id = me and id not in (
    select id from public.push_subscriptions where user_id = me order by updated_at desc limit 10);
end $$;

create or replace function public.fv_push_remove(p_endpoint text)
returns void language sql security definer set search_path to '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

revoke execute on function public.fv_push_save(text, text, text, text), public.fv_push_remove(text) from public, anon;
grant execute on function public.fv_push_save(text, text, text, text), public.fv_push_remove(text) to authenticated;

-- 2) Configuration de l'envoi (lue uniquement par le déclencheur) --------------
create table if not exists public.fv_push_config (
  id int primary key default 1 check (id = 1),
  url text,      -- https://<projet>.supabase.co/functions/v1/send-push
  secret text    -- le même texte que le secret PUSH_WEBHOOK_SECRET de la fonction
);
alter table public.fv_push_config enable row level security;
revoke all on public.fv_push_config from anon, authenticated;
insert into public.fv_push_config (id) values (1) on conflict (id) do nothing;

-- 3) Chaque nouvelle notification déclenche l'envoi Push ------------------------
-- Les appels entrants passent par ce même chemin : fv_call_start insère déjà une notification.
create or replace function public.fv_push_on_notification()
returns trigger language plpgsql security definer set search_path to '' as $$
declare cfg public.fv_push_config;
begin
  select * into cfg from public.fv_push_config where id = 1;
  if cfg.url is null or cfg.secret is null then return new; end if;
  begin
    perform net.http_post(
      url := cfg.url,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', cfg.secret),
      body := jsonb_build_object('record', to_jsonb(new)),
      timeout_milliseconds := 5000);
  exception when others then
    null; -- une panne d'envoi ne doit jamais empêcher de créer la notification
  end;
  return new;
end $$;
revoke execute on function public.fv_push_on_notification() from public, anon, authenticated;

drop trigger if exists fv_push_after_notification on public.notifications;
create trigger fv_push_after_notification
  after insert on public.notifications
  for each row execute function public.fv_push_on_notification();
