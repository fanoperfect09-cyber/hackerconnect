-- Sociax : invitations par âge, fil, traduction, appels. Aucune donnée supprimée.

-- Préférences
alter table public.profiles
  add column if not exists translate_to text check (translate_to in ('fr','en','es','pt','ar','de')),
  add column if not exists calls_audio boolean not null default false,
  add column if not exists calls_video boolean not null default false;

-- Date de naissance : saisie une seule fois, 15 ans minimum, non modifiable
drop policy if exists user_private_settings_update_own on public.user_private_settings;
drop policy if exists user_private_settings_insert_own on public.user_private_settings;
create policy user_private_settings_insert_own on public.user_private_settings for insert to authenticated
  with check (user_id = (select auth.uid()) and birth_date is not null
    and birth_date between date '1900-01-01' and (current_date - interval '15 years')::date);
revoke all on public.user_private_settings from anon;
revoke update, delete, truncate on public.user_private_settings from authenticated;

-- La tranche d'âge d'un autre membre ne doit pas être consultable
drop policy if exists discussion_requests_send_age_safe on public.discussion_requests;
revoke execute on function public.fv_age_band(uuid) from public, anon, authenticated;

-- Invitations : un adulte et un mineur ne peuvent pas être mis en relation
create or replace function public.fv_invite(p_to uuid, p_msg text default '')
returns text language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); c public.contacts; v_actor text; n int; mine text;
begin
  if me is null then raise exception 'Connexion requise'; end if;
  if p_to is null or p_to = me or not exists (select 1 from public.profiles where id = p_to) then
    raise exception 'Membre introuvable';
  end if;
  mine := public.fv_age_band(me);
  if mine not in ('minor','adult') then raise exception 'Indique d’abord ta date de naissance.'; end if;
  if public.fv_age_band(p_to) <> mine then
    raise exception 'Invitation impossible pour le moment. Ce membre doit peut-être d’abord se reconnecter pour compléter son compte.';
  end if;
  select coalesce(pseudo,'Un membre') into v_actor from public.profiles where id = me;
  select * into c from public.contacts
    where least(requester_id, addressee_id) = least(me, p_to) and greatest(requester_id, addressee_id) = greatest(me, p_to);
  if found then
    if c.status = 'accepted' then return 'accepted'; end if;
    if c.status = 'pending' and c.requester_id = p_to then
      update public.contacts set status = 'accepted', updated_at = now() where id = c.id;
      insert into public.notifications(recipient_id, actor_id, type, entity_id, title, body, url)
      values (p_to, me, 'invite', c.id, 'Invitation acceptée', left('@' || v_actor || ' a accepté de discuter avec toi.', 240), '/messages.html?with=' || me);
      return 'accepted';
    end if;
    return 'pending';
  end if;
  select count(*) into n from public.contacts where requester_id = me and created_at > now() - interval '1 day';
  if n >= 20 then raise exception 'Trop d’invitations envoyées aujourd’hui. Réessaie demain.'; end if;
  insert into public.contacts(requester_id, addressee_id, message) values (me, p_to, left(btrim(coalesce(p_msg,'')), 200)) returning * into c;
  insert into public.notifications(recipient_id, actor_id, type, entity_id, title, body, url)
  values (p_to, me, 'invite', c.id, 'Nouvelle invitation', left('@' || v_actor || ' veut discuter avec toi.', 240), '/messages.html');
  return 'pending';
end $$;

-- Le destinataire ne peut modifier que l'accusé de lecture, jamais le texte
revoke update on public.dm_messages from authenticated;
grant update (read_at) on public.dm_messages to authenticated;

-- Fil : photos
alter table public.posts add column if not exists media_path text;
alter table public.posts drop constraint if exists posts_content_check;
alter table public.posts add constraint posts_content_check
  check (char_length(content) <= 1000 and (media_path is not null or char_length(content) >= 3));
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-media', 'post-media', false, 5242880, array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists sociax_media_read on storage.objects;
drop policy if exists sociax_media_add on storage.objects;
drop policy if exists sociax_media_del on storage.objects;
create policy sociax_media_read on storage.objects for select to authenticated using (bucket_id = 'post-media');
create policy sociax_media_add on storage.objects for insert to authenticated
  with check (bucket_id = 'post-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy sociax_media_del on storage.objects for delete to authenticated
  using (bucket_id = 'post-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Les auteurs de publications et de commentaires ont un nom visible
create or replace function public.fv_can_see(p uuid)
returns boolean language plpgsql stable security definer set search_path to '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return false; end if;
  if p = uid then return true; end if;
  if public.hc_is_admin() then return true; end if;
  if exists (select 1 from public.contacts c
      where least(c.requester_id, c.addressee_id) = least(uid, p)
        and greatest(c.requester_id, c.addressee_id) = greatest(uid, p)
        and c.status in ('pending','accepted')) then return true; end if;
  if exists (select 1 from public.chat_messages m where m.author_id = p) then return true; end if;
  if exists (select 1 from public.posts x where x.author_id = p) then return true; end if;
  if exists (select 1 from public.comments x where x.author_id = p) then return true; end if;
  if exists (select 1 from public.spaces s
      where (s.owner_id = p or exists (select 1 from public.space_members x where x.space_id = s.id and x.user_id = p))
        and (s.owner_id = uid or exists (select 1 from public.space_members y where y.space_id = s.id and y.user_id = uid))) then return true; end if;
  return false;
end $$;

-- Traduction : cache et quota (réservés à la fonction serveur)
create table if not exists public.fv_translations (
  hash text not null, target text not null, translated text not null,
  created_at timestamptz not null default now(), primary key (hash, target));
create table if not exists public.fv_translation_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default current_date, chars int not null default 0, primary key (user_id, day));
alter table public.fv_translations enable row level security;
alter table public.fv_translation_usage enable row level security;
revoke all on public.fv_translations, public.fv_translation_usage from anon, authenticated;
create or replace function public.fv_translation_quota(p_user uuid, p_chars int)
returns boolean language plpgsql security definer set search_path to '' as $$
declare total int;
begin
  insert into public.fv_translation_usage as u (user_id, chars) values (p_user, p_chars)
  on conflict (user_id, day) do update set chars = u.chars + p_chars returning u.chars into total;
  return total <= 10000;
end $$;
revoke execute on function public.fv_translation_quota(uuid, int) from public, anon, authenticated;
grant execute on function public.fv_translation_quota(uuid, int) to service_role;

-- Appels audio / vidéo
create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  caller_id uuid not null references auth.users(id) on delete cascade,
  callee_id uuid not null references auth.users(id) on delete cascade,
  video boolean not null default false,
  status text not null default 'ringing' check (status in ('ringing','accepted','declined','ended','missed')),
  offer text, answer text,
  created_at timestamptz not null default now(), answered_at timestamptz, ended_at timestamptz);
create index if not exists calls_callee_idx on public.calls (callee_id, created_at desc);
create index if not exists calls_caller_idx on public.calls (caller_id, created_at desc);
alter table public.calls enable row level security;
revoke all on public.calls from anon, authenticated;
grant select on public.calls to authenticated;
drop policy if exists calls_read on public.calls;
create policy calls_read on public.calls for select to authenticated
  using ((select auth.uid()) in (caller_id, callee_id));

create or replace function public.fv_call_start(p_to uuid, p_video boolean, p_offer text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); a public.profiles; b public.profiles; mine text; theirs text; v_id uuid;
begin
  if me is null then raise exception 'Connexion requise'; end if;
  if p_to is null or p_to = me or not public.fv_is_contact(me, p_to) then
    raise exception 'Les appels sont réservés à tes contacts acceptés.'; end if;
  if char_length(coalesce(p_offer,'')) not between 10 and 100000 then raise exception 'Appel invalide'; end if;
  mine := public.fv_age_band(me); theirs := public.fv_age_band(p_to);
  if mine not in ('minor','adult') or theirs <> mine then raise exception 'Appel impossible avec ce membre.'; end if;
  if p_video and mine <> 'adult' then raise exception 'Les appels vidéo sont réservés aux 18 ans et plus.'; end if;
  select * into a from public.profiles where id = me;
  select * into b from public.profiles where id = p_to;
  if not (case when p_video then a.calls_video else a.calls_audio end) then
    raise exception 'Active d’abord ce type d’appel dans l’onglet Appels.'; end if;
  if b.ghost_mode or not (case when p_video then b.calls_video else b.calls_audio end) then
    raise exception 'Ce membre n’accepte pas ce type d’appel pour le moment.'; end if;
  if (select count(*) from public.calls where caller_id = me and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Limite d’appels atteinte pour aujourd’hui.'; end if;
  update public.calls set status = 'missed', offer = null, ended_at = now()
    where status = 'ringing' and created_at < now() - interval '60 seconds' and (caller_id = me or callee_id = p_to);
  insert into public.calls(caller_id, callee_id, video, offer) values (me, p_to, p_video, p_offer) returning id into v_id;
  insert into public.notifications(recipient_id, actor_id, type, entity_id, title, body, url)
  values (p_to, me, 'message', v_id, case when p_video then 'Appel vidéo entrant' else 'Appel vocal entrant' end,
          left('@' || coalesce(a.pseudo,'Un membre') || ' t’appelle.', 240), '/messages.html?with=' || me);
  return v_id;
end $$;

create or replace function public.fv_call_answer(p_id uuid, p_answer text)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if char_length(coalesce(p_answer,'')) not between 10 and 100000 then raise exception 'Appel invalide'; end if;
  update public.calls c set status = 'accepted', answer = p_answer, answered_at = now()
  where c.id = p_id and c.callee_id = auth.uid() and c.status = 'ringing'
    and c.created_at > now() - interval '90 seconds' and public.fv_is_contact(c.caller_id, c.callee_id);
  if not found then raise exception 'Cet appel n’est plus disponible.'; end if;
end $$;

create or replace function public.fv_call_end(p_id uuid)
returns void language sql security definer set search_path to '' as $$
  update public.calls set
    status = case when status = 'accepted' then 'ended'
                  when auth.uid() = callee_id then 'declined' else 'missed' end,
    offer = null, answer = null, ended_at = now()
  where id = p_id and auth.uid() in (caller_id, callee_id) and status in ('ringing','accepted');
$$;
revoke execute on function public.fv_call_start(uuid, boolean, text), public.fv_call_answer(uuid, text), public.fv_call_end(uuid) from public, anon;
grant execute on function public.fv_call_start(uuid, boolean, text), public.fv_call_answer(uuid, text), public.fv_call_end(uuid) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='calls') then
    alter publication supabase_realtime add table public.calls;
  end if;
end $$;
