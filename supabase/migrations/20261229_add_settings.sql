-- One row of shop settings shared by every phone that logs in. payment_details is printed on customer invoices.
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  payment_details text,
  updated_at timestamptz not null default now()
);
alter table public.settings enable row level security;
create policy "authenticated full access" on public.settings for all to authenticated using (true) with check (true);
