begin;

alter table public.conversation_members add column last_read_at timestamptz;

alter table public.messages
  add column deleted_at timestamptz,
  drop constraint messages_body_check,
  add constraint messages_body_check check (char_length(body) <= 4000
    and (body <> '' or file_path is not null or deleted_at is not null));

-- "Delete for me"
create table public.hidden_messages (
  user_id uuid default auth.uid() references auth.users on delete cascade,
  message_id uuid references public.messages on delete cascade,
  primary key (user_id, message_id)
);
alter table public.hidden_messages enable row level security;
revoke all on public.hidden_messages from anon, authenticated;
grant select, insert (message_id) on public.hidden_messages to authenticated;
grant all on public.hidden_messages to service_role;
create policy "see your hidden list" on public.hidden_messages
  for select to authenticated using (user_id = auth.uid());
create policy "hide for yourself" on public.hidden_messages
  for insert to authenticated with check (user_id = auth.uid()
    and exists (select 1 from public.messages m where m.id = message_id));

create function public.mark_read(chat uuid, up_to timestamptz) returns void
language sql security definer set search_path = '' as $$
  update public.conversation_members set last_read_at = least(up_to, now())
  where conversation_id = chat and user_id = auth.uid() and private.in_chat(chat)
    and (last_read_at is null or last_read_at < least(up_to, now()));
$$;

create function public.delete_for_everyone(message uuid) returns void
language sql security definer set search_path = '' as $$
  update public.messages
  set body = '', file_path = null, file_name = null, file_type = null, deleted_at = now()
  where id = message and sender_id = auth.uid() and private.in_chat(conversation_id);
$$;

revoke execute on function public.mark_read(uuid, timestamptz),
  public.delete_for_everyone(uuid) from public, anon;
grant execute on function public.mark_read(uuid, timestamptz),
  public.delete_for_everyone(uuid) to authenticated;
revoke delete on public.messages from authenticated;

create policy "delete your own files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'attachments' and owner_id = auth.uid()::text);

commit;
