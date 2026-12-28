begin;

-- Profile photos, private to members
alter table public.profiles add column avatar_path text
  check (avatar_path is null or avatar_path like id::text || '/%');
grant update (avatar_path) on public.profiles to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('avatars', 'avatars', false, 2097152)
on conflict (id) do update set public = false, file_size_limit = 2097152;

create policy "members see photos" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and private.is_member());
create policy "add your own photo" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and private.is_member()
    and (storage.foldername(name))[1] = auth.uid()::text);
create policy "remove your own photo" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Online status
create table public.user_status (
  user_id uuid primary key references auth.users on delete cascade,
  sharing boolean not null default true,
  last_seen timestamptz
);
alter table public.user_status enable row level security;
revoke all on public.user_status from anon, authenticated;
grant select on public.user_status to authenticated;
grant all on public.user_status to service_role;
create policy "see your own status" on public.user_status
  for select to authenticated using (user_id = auth.uid());

create function private.shares(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select sharing from public.user_status where user_id = person), true);
$$;

create function public.set_sharing(enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member() then raise exception 'Not allowed'; end if;
  insert into public.user_status (user_id, sharing) values (auth.uid(), enabled)
  on conflict (user_id) do update set sharing = enabled,
    last_seen = case when enabled then user_status.last_seen end;
end $$;

create function public.touch() returns void
language sql security definer set search_path = '' as $$
  insert into public.user_status (user_id, last_seen)
  select auth.uid(), now() where private.is_member()
  on conflict (user_id) do update set last_seen = now() where user_status.sharing;
$$;

-- Returns nothing unless both people share their status
create function public.chat_status(chat uuid)
returns table (user_id uuid, last_seen timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.user_id, s.last_seen from public.conversation_members m
  join public.user_status s on s.user_id = m.user_id
  join public.profiles p on p.id = m.user_id
  where m.conversation_id = chat and m.user_id <> auth.uid()
    and s.sharing and p.removed_at is null
    and private.shares(auth.uid()) and private.in_chat(chat);
$$;

-- Typing signals: chat members who share their status only
create function private.can_type(topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when topic ~ '^typing:[0-9a-f-]{36}$'
    then private.in_chat(split_part(topic, ':', 2)::uuid) and private.shares(auth.uid())
    else false end;
$$;
create policy "receive typing" on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast'
    and private.can_type((select realtime.topic())));
create policy "send typing" on realtime.messages for insert to authenticated
  with check (realtime.messages.extension = 'broadcast'
    and private.can_type((select realtime.topic())));

revoke execute on function public.set_sharing(boolean), public.touch(),
  public.chat_status(uuid) from public, anon;
grant execute on function public.set_sharing(boolean), public.touch(),
  public.chat_status(uuid) to authenticated;

alter publication supabase_realtime add table public.profiles;

commit;
