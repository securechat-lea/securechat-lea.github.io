begin;

-- Pins and archive are private to each person
create table public.chat_settings (
  user_id uuid not null references auth.users on delete cascade,
  conversation_id uuid not null references public.conversations on delete cascade,
  pinned boolean not null default false,
  archived boolean not null default false,
  primary key (user_id, conversation_id)
);
alter table public.chat_settings enable row level security;
revoke all on public.chat_settings from anon, authenticated;
grant select on public.chat_settings to authenticated;
grant all on public.chat_settings to service_role;
create policy "see your own settings" on public.chat_settings
  for select to authenticated using (user_id = auth.uid());

create function public.set_chat_flags(chat uuid, pin boolean, archive boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_chat(chat) then raise exception 'Not allowed'; end if;
  perform 1 from public.profiles where id = auth.uid() for update;
  if pin and not archive and (select count(*) from public.chat_settings
      where user_id = auth.uid() and pinned and conversation_id <> chat) >= 5 then
    raise exception 'You can pin up to 5 chats.';
  end if;
  insert into public.chat_settings values (auth.uid(), chat, pin and not archive, archive)
  on conflict (user_id, conversation_id)
  do update set pinned = excluded.pinned, archived = excluded.archived;
end $$;

-- One row per chat. Runs with your own access rules.
create function public.chat_list()
returns table (id uuid, is_group boolean, title text, member_ids uuid[],
  pinned boolean, archived boolean, unread bigint, last_body text,
  last_file_name text, last_file_type text, last_deleted boolean,
  last_sender uuid, last_at timestamptz)
language sql stable set search_path = '' as $$
  select c.id, c.is_group, c.title,
    array(select m.user_id from public.conversation_members m
          where m.conversation_id = c.id),
    coalesce(s.pinned, false), coalesce(s.archived, false),
    (select count(*) from public.messages x
     where x.conversation_id = c.id and x.sender_id <> auth.uid()
       and x.deleted_at is null
       and (me.last_read_at is null or x.created_at > me.last_read_at)
       and not exists (select 1 from public.hidden_messages h where h.message_id = x.id)),
    latest.body, latest.file_name, latest.file_type, latest.deleted_at is not null,
    latest.sender_id, coalesce(latest.created_at, c.created_at)
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id
  left join public.chat_settings s
    on s.conversation_id = c.id and s.user_id = auth.uid()
  left join lateral (
    select * from public.messages x
    where x.conversation_id = c.id
      and not exists (select 1 from public.hidden_messages h where h.message_id = x.id)
    order by x.created_at desc limit 1
  ) latest on true
  where me.user_id = auth.uid();
$$;

revoke execute on function public.set_chat_flags(uuid, boolean, boolean),
  public.chat_list() from public, anon;
grant execute on function public.set_chat_flags(uuid, boolean, boolean),
  public.chat_list() to authenticated;

alter publication supabase_realtime
  add table public.chat_settings, public.hidden_messages;

commit;
