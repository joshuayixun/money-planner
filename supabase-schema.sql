-- Money Tracker V2: run this entire script in Supabase → SQL Editor → New query.
-- Tables are private to each authenticated user through Row Level Security (RLS).

create table if not exists public.mt_accounts (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  type text not null default 'Other',
  opening numeric(12,2) not null default 0,
  payments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.mt_transactions (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('income','expense')),
  amount numeric(12,2) not null check (amount > 0),
  date date not null,
  category text not null,
  merchant text not null,
  location text not null default '',
  account_id text not null,
  payment text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint mt_transactions_account_fk
    foreign key (user_id, account_id)
    references public.mt_accounts(user_id, id)
    on delete restrict
);

create table if not exists public.mt_budgets (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  amount numeric(12,2) not null check (amount > 0),
  primary key (user_id, id),
  unique (user_id, category)
);

create table if not exists public.mt_categories (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('income','expense')),
  name text not null,
  primary key (user_id, id),
  unique (user_id, type, name)
);

alter table public.mt_accounts enable row level security;
alter table public.mt_transactions enable row level security;
alter table public.mt_budgets enable row level security;
alter table public.mt_categories enable row level security;

drop policy if exists "Users manage own accounts" on public.mt_accounts;
create policy "Users manage own accounts" on public.mt_accounts
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own transactions" on public.mt_transactions;
create policy "Users manage own transactions" on public.mt_transactions
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own budgets" on public.mt_budgets;
create policy "Users manage own budgets" on public.mt_budgets
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own categories" on public.mt_categories;
create policy "Users manage own categories" on public.mt_categories
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create index if not exists mt_transactions_user_date_idx
  on public.mt_transactions(user_id, date desc);
create index if not exists mt_transactions_user_account_idx
  on public.mt_transactions(user_id, account_id);

-- Enable Realtime for these tables (safe to run repeatedly).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mt_accounts'
  ) then alter publication supabase_realtime add table public.mt_accounts; end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mt_transactions'
  ) then alter publication supabase_realtime add table public.mt_transactions; end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mt_budgets'
  ) then alter publication supabase_realtime add table public.mt_budgets; end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mt_categories'
  ) then alter publication supabase_realtime add table public.mt_categories; end if;
end $$;
