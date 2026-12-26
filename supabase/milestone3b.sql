begin;

create table public.recovery_codes (
  user_id uuid primary key references public.profiles on delete cascade,
  code_hash text not null
);
alter table public.recovery_codes enable row level security;
revoke all on public.recovery_codes from anon, authenticated;
grant all on public.recovery_codes to service_role;

create function public.user_id_by_phone(number text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where phone = ltrim(number, '+');
$$;

create function public.end_sessions(target uuid) returns void
language sql security definer set search_path = '' as $$
  delete from auth.sessions where user_id = target;
$$;

revoke execute on function public.user_id_by_phone(text), public.end_sessions(uuid)
  from public, anon, authenticated;
grant execute on function public.user_id_by_phone(text), public.end_sessions(uuid)
  to service_role;

commit;
