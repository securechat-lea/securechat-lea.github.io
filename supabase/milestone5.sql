begin;

-- Private storage, 10 MB per file
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 10485760);

-- Files live in a folder named after their chat; only its members get in
create policy "chat members read files" on storage.objects
  for select to authenticated
  using (bucket_id = 'attachments'
    and private.in_chat(((storage.foldername(name))[1])::uuid));
create policy "chat members add files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'attachments'
    and private.in_chat(((storage.foldername(name))[1])::uuid));

alter table public.messages
  add column file_path text,
  add column file_name text,
  add column file_type text,
  alter column body set default '',
  drop constraint messages_body_check,
  add constraint messages_body_check check
    (char_length(body) <= 4000 and (body <> '' or file_path is not null)),
  add constraint messages_file_check check (file_path is null or
    (file_path like conversation_id::text || '/%'
     and file_name is not null and file_type is not null));

grant insert (file_path, file_name, file_type) on public.messages to authenticated;

commit;
