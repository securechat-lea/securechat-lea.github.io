begin;

-- A reply must point to a message in the same chat
alter table public.messages
  add constraint messages_id_chat unique (id, conversation_id);
alter table public.messages
  add column reply_to uuid,
  add constraint messages_reply_fk foreign key (reply_to, conversation_id)
    references public.messages (id, conversation_id) on delete set null (reply_to);
grant insert (reply_to) on public.messages to authenticated;

-- Runs with your own access rules, so it only finds what you can read
create function public.search_messages(term text, chat uuid default null)
returns table (id uuid, conversation_id uuid, sender_id uuid,
  body text, file_name text, created_at timestamptz)
language sql stable set search_path = '' as $$
  select m.id, m.conversation_id, m.sender_id, m.body, m.file_name, m.created_at
  from public.messages m
  where (chat is null or m.conversation_id = chat)
    and m.deleted_at is null
    and (strpos(lower(m.body), lower(term)) > 0
      or strpos(lower(coalesce(m.file_name, '')), lower(term)) > 0)
    and not exists (select 1 from public.hidden_messages h where h.message_id = m.id)
  order by m.created_at desc
  limit 50;
$$;
revoke execute on function public.search_messages(text, uuid) from public, anon;
grant execute on function public.search_messages(text, uuid) to authenticated;

commit;
