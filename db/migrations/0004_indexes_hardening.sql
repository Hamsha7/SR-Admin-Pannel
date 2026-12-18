-- Audit fixes (Dec 2026): indexes for every foreign key and the app's hot queries, pinned function search_path,
-- and a security-invoker view. Safe to re-run.

create index if not exists media_poster_idx on media(poster_media_id);
create index if not exists media_created_idx on media(created_at desc) where archived_at is null;
create index if not exists categories_department_idx on categories(department_id);
create index if not exists categories_parent_idx on categories(parent_id);
create index if not exists categories_size_system_idx on categories(size_system_id);
create index if not exists categories_return_rule_idx on categories(default_return_rule_id);
create index if not exists categories_banner_idx on categories(banner_media_id);
create index if not exists products_department_idx on products(department_id);
create index if not exists products_garment_type_idx on products(garment_type_id);
create index if not exists products_return_rule_idx on products(return_rule_id);
create index if not exists products_updated_idx on products(updated_at desc);
create index if not exists products_live_idx on products(sort_weight desc, created_at desc) where archived_at is null and is_active;
create index if not exists product_attributes_def_idx on product_attributes(attribute_definition_id);
create index if not exists product_variants_color_idx on product_variants(color_id);
create index if not exists stock_movements_variant_idx on stock_movements(variant_id, at desc);
create index if not exists product_media_color_idx on product_media(color_id);
create index if not exists product_media_media_idx on product_media(media_id);
create index if not exists product_media_order_idx on product_media(product_id, sort_order);
create index if not exists product_relations_related_idx on product_relations(related_product_id);
create index if not exists collections_cover_idx on collections(cover_media_id);
create index if not exists page_sections_media_idx on page_sections(media_id);
create index if not exists page_sections_video_idx on page_sections(video_media_id);
create index if not exists video_placements_video_idx on video_placements(video_media_id);
create index if not exists video_placements_product_idx on video_placements(product_id);
create index if not exists video_placements_placement_idx on video_placements(placement, sort_order);
create index if not exists offer_products_product_idx on offer_products(product_id);
create index if not exists notifications_image_idx on notifications(image_media_id);
create index if not exists notifications_product_idx on notifications(product_id);
create index if not exists notifications_status_idx on notifications(status, scheduled_at);
create index if not exists reviews_customer_idx on reviews(customer_id);
create index if not exists orders_customer_idx on orders(customer_id);
create index if not exists orders_placed_idx on orders(placed_at desc);
create index if not exists order_items_order_idx on order_items(order_id);
create index if not exists order_items_product_idx on order_items(product_id);
create index if not exists return_requests_order_idx on return_requests(order_id);
create index if not exists return_requests_item_idx on return_requests(order_item_id);

-- Supabase linter: functions must not use a caller-controlled search_path.
alter function set_updated_at() set search_path = public, pg_temp;
alter function bump_catalog_version() set search_path = public, pg_temp;

-- Supabase linter: views run with the caller's rights (anon/authenticated have no grants anyway).
do $$
begin
  if current_setting('server_version_num')::int >= 150000 then
    execute 'alter view live_products set (security_invoker = true)';
  end if;
end $$;

-- Every table (including ones added later) keeps RLS on with no anon/authenticated policies.
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon, authenticated;
    revoke all on all sequences in schema public from anon, authenticated;
    revoke execute on all functions in schema public from anon, authenticated;
    -- and for objects created later by migrations
    alter default privileges in schema public revoke all on tables from anon, authenticated;
    alter default privileges in schema public revoke all on sequences from anon, authenticated;
    alter default privileges in schema public revoke execute on functions from anon, authenticated;
  end if;
end $$;
