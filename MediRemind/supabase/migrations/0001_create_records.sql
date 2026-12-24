create table if not exists public.records (
  owner uuid primary key references auth.users(id) on delete cascade,
  version integer not null,
  body text not null,
  window_start bigint,
  writes integer
);

alter table public.records enable row level security;

revoke all on public.records from anon, authenticated;
grant select, insert, update on public.records to authenticated;

create policy "records_select_own" on public.records for select to authenticated using ((select auth.uid()) = owner);
create policy "records_insert_own" on public.records for insert to authenticated with check ((select auth.uid()) = owner);
create policy "records_update_own" on public.records for update to authenticated using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner);
