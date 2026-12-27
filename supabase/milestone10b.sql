begin;

alter table public.chat_settings
  add column trashed_at timestamptz,   -- recoverable
  add column cleared_at timestamptz;   -- gone for good, for this person

create function private.hidden_before(chat uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select coalesce((select greatest(cleared_at, trashed_at) from public.chat_settings
    where user_id = auth.uid() and conversation_id = chat), '-infinity');
$$;

-- Trashed and deleted history is hidden everywhere, including search
alter policy "read your chats" on public.messages
  using (private.in_chat(conversation_id)
    and (expires_at is null or expires_at > now())
    and created_at > private.hidden_before(conversation_id));

create function public.chat_trash(chat uuid, action text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_chat(chat) or action not in ('trash', 'restore', 'purge', 'delete')
  then raise exception 'Not allowed'; end if;
  insert into public.chat_settings (user_id, conversation_id)
  values (auth.uid(), chat) on conflict do nothing;
  update public.chat_settings set
    pinned = pinned and action in ('restore', 'purge'),
    trashed_at = case when action = 'trash' then now() end,
    cleared_at = case action when 'delete' then now()
      when 'purge' then greatest(cleared_at, trashed_at) else cleared_at end
  where user_id = auth.uid() and conversation_id = chat;
end $$;

drop function public.chat_list();
create function public.chat_list()
returns table (id uuid, is_group boolean, title text, member_ids uuid[],
  pinned boolean, archived boolean, unread bigint, last_body text,
  last_file_name text, last_file_type text, last_deleted boolean,
  last_sender uuid, last_at timestamptz, trashed boolean, hidden boolean)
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
    latest.sender_id, coalesce(latest.created_at, c.created_at),
    s.trashed_at is not null,
    greatest(s.cleared_at, s.trashed_at) is not null and latest.id is null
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

revoke execute on function public.chat_trash(uuid, text), public.chat_list()
  from public, anon;
grant execute on function public.chat_trash(uuid, text), public.chat_list()
  to authenticated;

commit;
