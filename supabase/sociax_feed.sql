-- Sociax : préparation du fil. À exécuter UNE fois dans Supabase > SQL Editor.
-- Le script ne supprime rien : il ajoute des colonnes / tables / règles seulement si elles manquent.

-- 1) Colonnes utilisées par le fil sur la table "posts" existante
alter table public.posts add column if not exists media_path text;
alter table public.posts add column if not exists created_at timestamptz not null default now();

-- 2) J'aime (le type de post_id s'adapte au type de posts.id)
do $$
declare t text;
begin
  select format_type(atttypid, atttypmod) into t
  from pg_attribute where attrelid = 'public.posts'::regclass and attname = 'id';
  execute format($f$
    create table if not exists public.post_likes (
      post_id %s not null references public.posts(id) on delete cascade,
      user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
      created_at timestamptz not null default now(),
      primary key (post_id, user_id)
    )$f$, t);
end $$;

alter table public.post_likes enable row level security;
drop policy if exists sociax_likes_read on public.post_likes;
drop policy if exists sociax_likes_add  on public.post_likes;
drop policy if exists sociax_likes_del  on public.post_likes;
create policy sociax_likes_read on public.post_likes for select to authenticated using (true);
create policy sociax_likes_add  on public.post_likes for insert to authenticated with check (user_id = auth.uid());
create policy sociax_likes_del  on public.post_likes for delete to authenticated using (user_id = auth.uid());

-- 3) Photos des publications : bucket privé (URL signées), un dossier par auteur
insert into storage.buckets (id, name, public) values ('post-media', 'post-media', false)
on conflict (id) do nothing;

drop policy if exists sociax_media_read on storage.objects;
drop policy if exists sociax_media_add  on storage.objects;
drop policy if exists sociax_media_del  on storage.objects;
create policy sociax_media_read on storage.objects for select to authenticated
  using (bucket_id = 'post-media');
create policy sociax_media_add on storage.objects for insert to authenticated
  with check (bucket_id = 'post-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy sociax_media_del on storage.objects for delete to authenticated
  using (bucket_id = 'post-media' and (storage.foldername(name))[1] = auth.uid()::text);

-- 4) À vérifier à la main (je ne vois pas ces règles depuis le code) :
--    * la table "posts" doit autoriser select + insert (author_id = auth.uid()) + delete de ses propres lignes
--    * la table "reports" doit autoriser l'insertion (post_id, reporter_id, reason)
--    * si publier échoue avec un message sur "category" : la colonne a une contrainte héritée de HackerConnect.
--      Liste-la avec :
--        select conname, pg_get_constraintdef(oid) from pg_constraint
--        where conrelid = 'public.posts'::regclass and contype = 'c';
--      puis supprime celle qui limite les valeurs de category :  alter table public.posts drop constraint <nom>;
