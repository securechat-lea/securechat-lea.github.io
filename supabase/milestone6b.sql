begin;

alter table public.messages add column reactions jsonb not null default '{}';
alter table public.profiles add column auto_delete_days int
  check (auto_delete_days in (1, 7, 30));
grant update (auto_delete_days) on public.profiles to authenticated;

alter policy "edit your own" on public.messages
  using (sender_id = auth.uid() and deleted_at is null
    and private.in_chat(conversation_id));

-- One reaction per person per message; null removes it
create function public.react(message uuid, emoji text) returns void
language sql security definer set search_path = '' as $$
  update public.messages set reactions = case
    when emoji is null then reactions - auth.uid()::text
    else reactions || jsonb_build_object(auth.uid()::text, emoji) end
  where id = message and deleted_at is null and private.in_chat(conversation_id)
    and (emoji is null or char_length(emoji) <= 8);
$$;

-- The database sets the expiry from the sender's own setting
create function private.set_expiry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.expires_at := (select now() + make_interval(days => auto_delete_days)
    from public.profiles where id = new.sender_id);
  return new;
end $$;
create trigger messages_expiry before insert on public.messages
for each row execute function private.set_expiry();

create function public.my_expired_files() returns setof text
language sql security definer set search_path = '' as $$
  select file_path from public.messages
  where sender_id = auth.uid() and expires_at < now() and file_path is not null;
$$;

create function public.purge_expired(removed text[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.messages
  where sender_id = auth.uid() and expires_at < now()
    and (file_path is null or file_path = any(removed));
$$;

revoke execute on function public.react(uuid, text), public.my_expired_files(),
  public.purge_expired(text[]) from public, anon;
grant execute on function public.react(uuid, text), public.my_expired_files(),
  public.purge_expired(text[]) to authenticated;

-- Hourly cleanup of expired text messages
create extension if not exists pg_cron;
select cron.schedule('purge-expired', '0 * * * *',
  $job$ delete from public.messages where expires_at < now() and file_path is null $job$);

commit;
