-- 20 Dec 2026 (Social upgrade §2): an optional logo for light backgrounds, uploaded in Admin → Website, used on social
-- pictures when the logo colour is "Your uploaded logos" (dark backgrounds keep the website logo).
alter table brand_assets drop constraint if exists brand_assets_kind_check;
alter table brand_assets add constraint brand_assets_kind_check check (kind in ('logo', 'icon', 'logo_dark'));
