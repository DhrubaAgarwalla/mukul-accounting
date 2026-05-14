-- ================================================================
-- CashBook Pro — Supabase SQL Schema
-- Run this ONCE in Supabase SQL Editor (supabase.com → SQL Editor)
-- ================================================================

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Companies table
create table companies (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  type text default 'Individual',
  color text default '#4f46e5',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Company Settings (stored as JSONB blob)
create table company_settings (
  company_id text primary key references companies(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);

-- Ledgers
create table ledgers (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  group_id text not null,
  open_bal numeric default 0,
  type text default 'Dr',
  is_system boolean default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Vouchers (entries stored as JSONB arrays)
create table vouchers (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  voucher_no text,
  type text not null,
  date text not null,
  narration text,
  total_amount numeric default 0,
  entries jsonb default '[]'::jsonb,
  stock_entries jsonb default '[]'::jsonb,
  gst_summary jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Stock Items
create table stock_items (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  hsn text,
  unit text default 'pcs',
  gst_rate numeric default 0,
  open_qty numeric default 0,
  open_rate numeric default 0,
  created_at timestamptz default now()
);

-- E-Way Bills (stored as JSONB blob)
create table eway_bills (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz default now()
);

-- ================================================================
-- Row Level Security — each user sees ONLY their own data
-- ================================================================
alter table companies enable row level security;
alter table company_settings enable row level security;
alter table ledgers enable row level security;
alter table vouchers enable row level security;
alter table stock_items enable row level security;
alter table eway_bills enable row level security;

create policy "own_companies" on companies for all using (auth.uid() = user_id);
create policy "own_settings"  on company_settings for all using (auth.uid() = user_id);
create policy "own_ledgers"   on ledgers for all using (auth.uid() = user_id);
create policy "own_vouchers"  on vouchers for all using (auth.uid() = user_id);
create policy "own_stock"     on stock_items for all using (auth.uid() = user_id);
create policy "own_ewaybills" on eway_bills for all using (auth.uid() = user_id);

-- Performance indexes
create index idx_vouchers_company_date on vouchers(company_id, date);
create index idx_ledgers_company on ledgers(company_id);
create index idx_vouchers_company on vouchers(company_id);
