begin;

alter table public.conversation_members add column joined_at timestamptz;

-- Newcomers see only messages sent after they joined
create or replace function private.hidden_before(chat uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select greatest('-infinity'::timestamptz,
    (select greatest(cleared_at, trashed_at) from public.chat_settings
      where user_id = auth.uid() and conversation_id = chat),
    (select joined_at from public.conversation_members
      where user_id = auth.uid() and conversation_id = chat));
$$;

create function public.manage_group(chat uuid, action text,
  person uuid default null, new_title text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  creator uuid;
  leaver uuid;
begin
  select created_by into creator from public.conversations
  where id = chat and is_group for update;
  if creator is null or not private.in_chat(chat) then
    raise exception 'Not allowed';
  end if;

  if action = 'rename' then
    if coalesce(trim(new_title), '') = '' then raise exception 'Enter a group name.'; end if;
    update public.conversations set title = left(trim(new_title), 60) where id = chat;
  elsif action = 'add' then
    if not exists (select 1 from public.profiles
        where id = person and removed_at is null) then
      raise exception 'That person is not a member.';
    end if;
    insert into public.conversation_members (conversation_id, user_id, joined_at)
    values (chat, person, now()) on conflict do nothing;
  elsif action in ('remove', 'leave') then
    leaver := case action when 'leave' then auth.uid() else person end;
    if action = 'remove' and leaver = creator then
      raise exception 'The group creator can’t be removed.';
    end if;
    delete from public.conversation_members
      where conversation_id = chat and user_id = leaver;
    delete from public.chat_settings
      where conversation_id = chat and user_id = leaver;
    if leaver = creator then
      update public.conversations set created_by = coalesce((
        select m.user_id from public.conversation_members m
        join public.profiles p on p.id = m.user_id
        where m.conversation_id = chat and p.removed_at is null
        order by m.joined_at nulls first limit 1), created_by)
      where id = chat;
    end if;
  else
    raise exception 'Unknown action';
  end if;
end $$;

-- If a creator is removed from the app, someone else takes over their groups
create function private.pass_on_groups() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations c set created_by = coalesce((
    select m.user_id from public.conversation_members m
    join public.profiles p on p.id = m.user_id
    where m.conversation_id = c.id and m.user_id <> new.id and p.removed_at is null
    order by m.joined_at nulls first limit 1), c.created_by)
  where c.is_group and c.created_by = new.id;
  return new;
end $$;
create trigger pass_on_groups after update of removed_at on public.profiles
for each row when (new.removed_at is not null)
execute function private.pass_on_groups();

revoke execute on function public.manage_group(uuid, text, uuid, text) from public, anon;
grant execute on function public.manage_group(uuid, text, uuid, text) to authenticated;

alter publication supabase_realtime add table public.conversations;

commit;
