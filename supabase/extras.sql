begin;
alter table public.chat_settings add column muted_until timestamptz;
alter table public.messages
  add column mentions uuid[] not null default '{}',
  add column forwarded boolean not null default false;
grant insert (mentions, forwarded) on public.messages to authenticated;

-- hours = null turns notifications back on
create function public.set_mute(chat uuid, hours int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_chat(chat) then raise exception 'Not allowed'; end if;
  insert into public.chat_settings (user_id, conversation_id, muted_until)
  values (auth.uid(), chat, now() + make_interval(hours => hours))
  on conflict (user_id, conversation_id) do update set muted_until = excluded.muted_until;
end $$;
revoke execute on function public.set_mute(uuid, int) from public, anon;
grant execute on function public.set_mute(uuid, int) to authenticated;
commit;
