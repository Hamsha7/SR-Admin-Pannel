-- Saint Roman admin: core schema (plain Postgres 15+, no Supabase-only features).
-- Portable to AWS RDS/Aurora: run with psql or `npm run db:migrate`.

create extension if not exists pgcrypto;

-- ---------- helpers ----------
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Single global counter the app polls to know "something changed".
create table if not exists app_meta (
  key text primary key,
  value bigint not null default 0,
  updated_at timestamptz not null default now()
);
insert into app_meta(key, value) values ('catalog_version', 1) on conflict do nothing;

-- Statement-level, with transition tables, so a statement that touches no rows does not bump the version.
create or replace function bump_catalog_version() returns trigger language plpgsql as $$
begin
  if exists (select 1 from changed_rows) then
    update app_meta set value = value + 1, updated_at = now() where key = 'catalog_version';
  end if;
  return null;
end $$;

-- ---------- admin & audit ----------
create table admin_users (
  user_id uuid primary key,              -- id from the auth provider (Supabase Auth today, Cognito later)
  email text not null unique,
  name text not null default '',
  role text not null check (role in ('owner','admin','catalog_editor','content_editor','support','viewer')),
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid
);

create table audit_log (
  id bigserial primary key,
  actor_id uuid,
  actor_email text,
  action text not null,                  -- create | update | delete | publish | archive | stock | send | ...
  entity text not null,                  -- products | coupons | ...
  entity_id text,
  before jsonb,
  after jsonb,
  at timestamptz not null default now()
);
create index audit_log_entity_idx on audit_log(entity, entity_id);
create index audit_log_at_idx on audit_log(at desc);

-- ---------- media library ----------
create table media (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('image','video')),
  bucket text not null,                  -- product-images | product-videos | cms-media
  path text not null,                    -- object key only, never a full URL
  mime text,
  size_bytes bigint,
  width int, height int,
  duration_sec numeric(8,2),
  aspect_ratio text,                     -- '9:16' | '4:5' | '1:1' | '16:9'
  poster_media_id uuid references media(id) on delete set null,
  alt_text text,
  tags text[] not null default '{}',
  original_name text,
  needs_photo boolean not null default false,  -- seeded from an app placeholder
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid,
  archived_at timestamptz,
  unique (bucket, path)
);

-- ---------- catalog ----------
create table departments (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9-]+$'),
  label text not null,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid
);

create table size_systems (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,             -- band_cup | alpha | waist | dual | age | ...
  label text not null,
  sizes text[] not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid
);

create table return_rules (
  id uuid primary key default gen_random_uuid(),
  label text not null unique,
  type text not null check (type in ('returnable','sealed_only','non_returnable')),
  window_days int check (window_days is null or window_days in (7,14)),
  exchange_allowed boolean not null default true,
  customer_text text not null default '',
  sort_order int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid,
  check ((type = 'returnable') = (window_days is not null))
);

create table categories (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments(id),
  key text not null unique check (key ~ '^[a-z0-9-]+$'),
  label text not null,
  parent_id uuid references categories(id) on delete set null,
  app_category_key text not null,        -- maps to the app enum: bras | panties | silk-slips | ...
  style_prefix text not null default 'GEN' check (style_prefix ~ '^[A-Z]{2,4}$'), -- SR-{prefix}-001
  size_system_id uuid references size_systems(id),
  default_return_rule_id uuid references return_rules(id),
  banner_media_id uuid references media(id) on delete set null,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid, archived_at timestamptz
);

create table garment_types (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references categories(id) on delete cascade,
  label text not null,
  app_subcategory text not null,         -- what the app filters on, e.g. 'Balconette'
  sort_order int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid,
  unique (category_id, label)
);

create table attribute_definitions (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references categories(id) on delete cascade,
  key text not null,
  label text not null,
  input_type text not null check (input_type in ('select','multiselect','text','number')),
  options text[] not null default '{}',
  required boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid,
  unique (category_id, key)
);

create table brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid
);

create table products (
  id uuid primary key default gen_random_uuid(),
  style_code text not null unique,
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),   -- the app's Product.id
  brand text not null,
  title text not null,
  subtitle text,
  department_id uuid not null references departments(id),
  category_id uuid not null references categories(id),
  garment_type_id uuid references garment_types(id),
  description text not null default '',
  fabric_type text not null default '',
  composition_care text not null default '',
  highlights text[] not null default '{}',
  price int not null check (price >= 1),
  mrp int not null,
  discount_override int check (discount_override is null or discount_override between 0 and 90),
  discount_percent int generated always as (
    coalesce(discount_override, case when mrp > price then round(((mrp - price)::numeric / mrp) * 100)::int else 0 end)
  ) stored,
  badge_text text,
  badge_tone text check (badge_tone is null or badge_tone in ('dark','crimson','gold','sand')),
  return_rule_id uuid references return_rules(id),
  sizes text[] not null default '{}',
  custom_sizes text[] not null default '{}',
  popular_size text,
  search_tags text[] not null default '{}',
  is_active boolean not null default true,
  is_new boolean not null default false,
  is_featured boolean not null default false,
  is_bestseller boolean not null default false,
  is_offer boolean not null default false,
  status text not null default 'draft' check (status in ('draft','scheduled','published','archived')),
  publish_at timestamptz,
  unpublish_at timestamptz,
  rating_avg numeric(3,2) not null default 0,
  review_count int not null default 0,
  recommend_percent int,
  sort_weight int not null default 0,
  version int not null default 1,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid, archived_at timestamptz,
  check (mrp >= price)
);
create index products_status_idx on products(status, is_active);
create index products_category_idx on products(category_id);
create index products_search_idx on products using gin (to_tsvector('simple', title || ' ' || style_code || ' ' || coalesce(subtitle,'')));

create table product_attributes (
  product_id uuid not null references products(id) on delete cascade,
  attribute_definition_id uuid not null references attribute_definitions(id) on delete cascade,
  value jsonb not null,
  primary key (product_id, attribute_definition_id)
);

create table product_colors (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  name text not null,
  hex text not null check (hex ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order int not null default 0,
  is_default boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (product_id, name)
);

create table product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  color_id uuid not null references product_colors(id) on delete cascade,
  size text not null,
  sku text not null unique,
  stock_qty int not null default 0 check (stock_qty >= 0),
  low_stock_threshold int not null default 3,
  price_override int,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (product_id, color_id, size)
);

create table stock_movements (
  id bigserial primary key,
  variant_id uuid not null references product_variants(id) on delete cascade,
  sku text not null,
  old_qty int, new_qty int not null,
  reason text not null default 'manual',     -- manual | csv_import | order | seed
  actor_id uuid,
  at timestamptz not null default now()
);

create table product_media (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  media_id uuid not null references media(id) on delete restrict,
  color_id uuid references product_colors(id) on delete cascade,
  kind text not null check (kind in ('image','video')),
  role text not null check (role in ('main','front','back','angle','detail','fit','showcase')),
  autoplay_muted boolean not null default true,
  loop boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index product_media_product_idx on product_media(product_id);

create table product_relations (
  product_id uuid not null references products(id) on delete cascade,
  related_product_id uuid not null references products(id) on delete cascade,
  type text not null default 'matching_set' check (type in ('matching_set','similar')),
  primary key (product_id, related_product_id)
);

-- ---------- merchandising / CMS ----------
create table collections (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  cover_media_id uuid references media(id) on delete set null,
  rule jsonb,
  product_ids uuid[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid
);

create table page_sections (
  id uuid primary key default gen_random_uuid(),
  page text not null check (page in ('home','explore','new_in','offers','women','men','kids','search')),
  section_type text not null check (section_type in ('hero','banner','split_banner','story','category_tile','circle','product_rail','video_reel','countdown','edit_list','gifting','filter_chip','highlight')),
  title text, subtitle text, cta_label text,
  media_id uuid references media(id) on delete set null,
  video_media_id uuid references media(id) on delete set null,
  target jsonb,
  product_query jsonb,
  product_ids uuid[] not null default '{}',
  extra jsonb not null default '{}',
  sort_order int not null default 0,
  starts_at timestamptz, ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid
);
create index page_sections_page_idx on page_sections(page, sort_order);

create table video_placements (
  id uuid primary key default gen_random_uuid(),
  video_media_id uuid not null references media(id) on delete cascade,
  placement text not null check (placement in ('home_featured','new_in','seasonal_offer','product_page')),
  product_id uuid references products(id) on delete cascade,
  title text,
  starts_at timestamptz, ends_at timestamptz,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid
);

-- ---------- promotions ----------
create table coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{3,20}$'),
  discount_type text not null check (discount_type in ('flat','percent')),
  amount int not null default 0,
  percent int check (percent is null or percent between 1 and 90),
  discount_text text not null,
  min_order int not null default 0,
  max_discount int,
  description text not null default '',
  starts_at timestamptz, ends_at timestamptz,
  usage_limit int, per_user_limit int,
  used_count int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid
);

create table offers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  scope text not null check (scope in ('product','category','department','all')),
  scope_ids uuid[] not null default '{}',
  discount_type text not null default 'percent' check (discount_type in ('percent','flat')),
  discount_percent int check (discount_percent is null or discount_percent between 1 and 90),
  flat_amount int,
  badge_text text,
  starts_at timestamptz, ends_at timestamptz,
  status text not null default 'draft' check (status in ('draft','applied','reverted')),
  applied_at timestamptz, reverted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid
);

create table offer_products (
  offer_id uuid not null references offers(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  previous_price int not null,
  previous_badge text,
  previous_is_offer boolean not null,
  primary key (offer_id, product_id)
);

-- ---------- customer-facing ops ----------
create table notifications (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('OFFERS','NEW IN','ORDERS','PERSONAL')),
  tag text not null default '',
  tag_tone text not null default 'sand' check (tag_tone in ('sand','dark','blush','light')),
  title text not null,
  body text not null,
  image_media_id uuid references media(id) on delete set null,
  target jsonb,
  audience text not null default 'all' check (audience in ('all','women','men','kids','segment','user')),
  audience_ref text,
  send_push boolean not null default true,
  scheduled_at timestamptz,
  sent_at timestamptz,
  sent_count int not null default 0,
  status text not null default 'draft' check (status in ('draft','scheduled','sent','failed','cancelled')),
  error text,
  product_id uuid references products(id) on delete set null,
  send_on_publish boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid
);

create table push_tokens (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  platform text,
  department_pref text check (department_pref is null or department_pref in ('women','men','kids','all')),
  customer_id uuid,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table customers (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid,
  name text not null,
  email text, phone text,
  tier text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  customer_id uuid references customers(id) on delete set null,
  author_name text not null,
  city text, size text, shade text,
  rating int not null check (rating between 1 and 5),
  headline text,
  text text not null,
  verified boolean not null default false,
  recommends boolean,
  dimensions text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_reply text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  updated_by uuid
);
create index reviews_product_idx on reviews(product_id, status);

create table store_settings (
  id int primary key default 1 check (id = 1),
  delivery_fee_standard int not null default 0,
  delivery_fee_express int not null default 0,
  delivery_fee_sameday int not null default 0,
  free_delivery_threshold int,
  gst_percent numeric(5,2) not null default 12,
  gift_wrap_price int not null default 0,
  support_phone text, support_email text,
  terms_text text not null default '', privacy_text text not null default '', returns_text text not null default '',
  app_min_version text,
  updated_at timestamptz not null default now(), updated_by uuid
);
insert into store_settings(id) values (1) on conflict do nothing;

create table orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid references customers(id) on delete set null,
  status text not null check (status in ('ATELIER DISPATCH PREP','VALET EN ROUTE','DELIVERED','CANCELLED','EXCHANGE REQUESTED')),
  subtotal int not null default 0, discount int not null default 0, promo_code text,
  delivery_fee int not null default 0, gst_included int not null default 0, total int not null default 0,
  payment_method_label text, transaction_id text,
  address jsonb,
  estimated_arrival text,
  delivered_at timestamptz,
  courier_name text, awb text,
  cancellation_reason text,
  refund_stage int,
  is_demo boolean not null default false,
  placed_at timestamptz not null default now(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  updated_by uuid
);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  product_slug text, title text not null, sku text,
  color text, size text,
  qty int not null default 1, unit_price int not null default 0
);

create table return_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  order_item_id uuid references order_items(id) on delete set null,
  resolution text not null check (resolution in ('Exchange','Return')),
  reason text, notes text, requested_size text,
  status text not null default 'requested' check (status in ('requested','approved','rejected','completed')),
  decision_note text,
  decided_by uuid, decided_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- ---------- triggers ----------
do $$
declare t text;
begin
  foreach t in array array['admin_users','media','departments','size_systems','return_rules','categories','garment_types',
    'attribute_definitions','brands','products','product_colors','product_variants','collections','page_sections',
    'video_placements','coupons','offers','notifications','customers','reviews','store_settings','orders','return_requests']
  loop
    execute format('create trigger %I_updated_at before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
  foreach t in array array['products','product_variants','product_colors','product_media','product_attributes','product_relations',
    'page_sections','video_placements','coupons','store_settings','categories','garment_types','size_systems','departments',
    'return_rules','media','notifications','reviews','collections']
  loop
    execute format('create trigger %I_bump_ins after insert on %I referencing new table as changed_rows for each statement execute function bump_catalog_version()', t, t);
    execute format('create trigger %I_bump_upd after update on %I referencing new table as changed_rows for each statement execute function bump_catalog_version()', t, t);
    execute format('create trigger %I_bump_del after delete on %I referencing old table as changed_rows for each statement execute function bump_catalog_version()', t, t);
  end loop;
end $$;

-- ---------- the app's publishing rule, in one place ----------
create or replace view live_products as
  select p.* from products p
  where p.archived_at is null
    and p.is_active
    and (p.status = 'published' or (p.status = 'scheduled' and p.publish_at is not null))
    and (p.publish_at is null or p.publish_at <= now())
    and (p.unpublish_at is null or p.unpublish_at > now());
