begin;

create table public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%'),
  user_id uuid not null references auth.users on delete cascade,
  p256dh text not null,
  auth_key text not null
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant all on public.push_subscriptions to service_role;

create function public.save_push(sub_endpoint text, sub_key text, sub_secret text)
returns void language sql security definer set search_path = '' as $$
  insert into public.push_subscriptions
  select sub_endpoint, auth.uid(), sub_key, sub_secret where private.is_member()
  on conflict (endpoint) do update
  set user_id = excluded.user_id, p256dh = excluded.p256dh, auth_key = excluded.auth_key;
$$;
revoke execute on function public.save_push(text, text, text) from public, anon;
grant execute on function public.save_push(text, text, text) to authenticated;

-- Account recovery now stops notifications to lost devices too
create or replace function public.end_sessions(target uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where user_id = target;
  delete from auth.sessions where user_id = target;
$$;

commit;
