create table if not exists public.verified_funders (
  id text primary key,
  name text not null,
  aliases text[] not null default '{}',
  official_domains text[] not null default '{}',
  email_domains text[] not null default '{}',
  careers_urls text[] not null default '{}',
  verification_status text not null default 'verified',
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.verified_funders enable row level security;
drop policy if exists "Verified funders are public" on public.verified_funders;
create policy "Verified funders are public" on public.verified_funders
  for select using (verification_status = 'verified');

insert into public.verified_funders (id,name,aliases,official_domains,email_domains,careers_urls,verification_status,verified_at)
values
('nsfas','NSFAS','{"nsfas","national student financial aid scheme"}','{"nsfas.org.za"}','{"nsfas.org.za"}','{"https://www.nsfas.org.za"}','verified',now()),
('eskom','Eskom','{"eskom"}','{"eskom.co.za"}','{"eskom.co.za"}','{"https://www.eskom.co.za/careers/"}','verified',now()),
('sasol','Sasol','{"sasol"}','{"sasol.com"}','{"sasol.com"}','{"https://www.sasol.com/careers"}','verified',now()),
('transnet','Transnet','{"transnet"}','{"transnet.net"}','{"transnet.net"}','{"https://www.transnet.net/Careers/"}','verified',now()),
('absa','Absa','{"absa"}','{"absa.co.za"}','{"absa.co.za"}','{"https://www.absa.co.za/careers/"}','verified',now()),
('standard-bank','Standard Bank','{"standard bank"}','{"standardbank.com","standardbank.co.za"}','{"standardbank.co.za"}','{"https://www.standardbank.com/sbg/standard-bank-group/careers"}','verified',now()),
('capitec','Capitec','{"capitec"}','{"capitecbank.co.za"}','{"capitecbank.co.za"}','{"https://www.capitecbank.co.za/about-us/careers/"}','verified',now()),
('funza-lushaka','Funza Lushaka','{"funza lushaka"}','{"education.gov.za"}','{"dbe.gov.za"}','{"https://www.education.gov.za"}','verified',now())
on conflict (id) do update set
  name=excluded.name,
  aliases=excluded.aliases,
  official_domains=excluded.official_domains,
  email_domains=excluded.email_domains,
  careers_urls=excluded.careers_urls,
  verification_status=excluded.verification_status,
  verified_at=excluded.verified_at;
