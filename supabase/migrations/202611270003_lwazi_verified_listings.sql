create table if not exists public.verified_listings (
  id text primary key,
  name text not null,
  domain text not null,
  title text not null,
  blurb text not null,
  deadline text,
  days_left integer,
  kind text not null,
  photo_keywords text,
  finder text,
  where_location text not null default 'za',
  countries text[] not null default '{}',
  apply_url text,
  requirements text[] not null default '{}',
  source_url text,
  created_at timestamptz not null default now()
);

alter table public.verified_listings enable row level security;
drop policy if exists "Verified listings are public" on public.verified_listings;
create policy "Verified listings are public" on public.verified_listings for select using (true);

insert into public.verified_listings
(id,name,domain,title,blurb,kind,where_location,countries,apply_url,source_url,requirements)
values
('demo-mock-funder','Sample Funder','localhost:3000','Sample Funder Bursary 2027 (demo)','Demo bursary used to test the assisted application flow.','Bursary','za','{}','http://localhost:3000/mock-funder','http://localhost:3000/mock-funder','{"Full name","ID copy","Matric or academic results"}')
on conflict (id) do update set title=excluded.title, apply_url=excluded.apply_url;
