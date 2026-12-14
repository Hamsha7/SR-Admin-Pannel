-- Product page "Atelier specifications" sections, editable per product.
alter table products
  add column if not exists fabric_story text not null default '',
  add column if not exists care_rituals text not null default '',
  add column if not exists delivery_note text not null default '',
  add column if not exists fit_note text not null default '',
  add column if not exists extra_sections jsonb not null default '[]'::jsonb;

alter table products drop constraint if exists products_extra_sections_array;
alter table products add constraint products_extra_sections_array check (jsonb_typeof(extra_sections) = 'array');

-- Section titles and the default delivery text, shared by all products (editable in Settings).
alter table store_settings
  add column if not exists spec_title_description text not null default 'Atelier Description & Design Notes',
  add column if not exists spec_title_fabric text not null default 'Fabric, Traceability & Craft',
  add column if not exists spec_title_care text not null default 'Preservation & Care Rituals',
  add column if not exists spec_title_delivery text not null default 'Complimentary Delivery & Doorstep Fitting',
  add column if not exists default_delivery_note text not null default
    'Arrives in an archival Saint Roman box with complimentary 14-day white-glove size exchange at your residence.',
  add column if not exists default_fit_note text not null default
    'Most clients who wear {size} report a bespoke, gently lifted sensation. 94% kept their regular size.';

-- Ratings imported from before the admin panel (e.g. the app's 4.9 ★ from 184 reviews).
-- Shown rating = these combined with approved reviews written since.
alter table products
  add column if not exists base_rating numeric(3,2) not null default 0 check (base_rating between 0 and 5),
  add column if not exists base_review_count int not null default 0 check (base_review_count >= 0);
update products p set
  base_review_count = greatest(0, p.review_count - (select count(*) from reviews r where r.product_id = p.id and r.status = 'approved')),
  base_rating = p.rating_avg
where p.base_review_count = 0;

-- `select p.*` in a view is frozen at creation time: recreate it so it includes the new columns.
drop view if exists live_products;
create view live_products as
  select p.* from products p
  where p.archived_at is null
    and p.is_active
    and (p.status = 'published' or (p.status = 'scheduled' and p.publish_at is not null))
    and (p.publish_at is null or p.publish_at <= now())
    and (p.unpublish_at is null or p.unpublish_at > now());

-- Keep the recreated view private (Supabase grants new objects to anon/authenticated by default).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.live_products from anon, authenticated;
  end if;
end $$;
