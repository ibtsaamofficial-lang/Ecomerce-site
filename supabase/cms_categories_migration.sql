-- =============================================================================
-- Skylo — Advanced Category, Media Library, Featured Products & Page Builder CMS
-- =============================================================================
-- Run once in Supabase SQL Editor:
-- https://supabase.com/dashboard/project/hflokdmvuokaghipijcu/sql/new
--
-- Safe & Idempotent:
-- - Does NOT delete any existing products, variants, orders, or CJ mappings.
-- - Keeps Row Level Security (RLS) strictly enabled on every table.
-- - Public users can read ONLY published / active content.
-- - Only authorized admins (public.is_admin()) can create, update, or delete.
-- =============================================================================

-- 1. Allow dynamic categories on existing public.products (safe migration)
DO $$
DECLARE
  con_name text;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'products'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%category_key%'
  LOOP
    EXECUTE format('ALTER TABLE public.products DROP CONSTRAINT IF EXISTS %I', con_name);
  END LOOP;
END $$;

-- 2. Categories Table
CREATE TABLE IF NOT EXISTS public.categories (
  id           uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  slug         text        UNIQUE NOT NULL,
  name         text        NOT NULL,
  description  text        NOT NULL DEFAULT '',
  image_url    text,
  icon         text        NOT NULL DEFAULT '🛍️',
  is_active    boolean     NOT NULL DEFAULT true,
  show_on_home boolean     NOT NULL DEFAULT true,
  sort_order   integer     NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_categories_slug       ON public.categories (slug);
CREATE INDEX IF NOT EXISTS idx_categories_sort_order ON public.categories (sort_order ASC);
CREATE INDEX IF NOT EXISTS idx_categories_active     ON public.categories (is_active);

-- Seed the 4 initial Skylo categories (never overwrites existing edits)
INSERT INTO public.categories (slug, name, description, icon, is_active, show_on_home, sort_order)
VALUES
  ('men',         'Men''s Collection',   'Sweatshirts, linen shirts & tailored chinos.', '👕', true, true, 1),
  ('women',       'Women''s Collection', 'Cotton dresses, knitwear & everyday staples.', '👗', true, true, 2),
  ('footwear',    'Footwear',            'Leather sneakers & cushioned recovery slides.', '👟', true, true, 3),
  ('accessories', 'Accessories',         'Commuter backpacks & heavy canvas totes.',     '🎒', true, true, 4)
ON CONFLICT (slug) DO NOTHING;

-- 3. Product ↔ Additional Categories Join Table
CREATE TABLE IF NOT EXISTS public.product_categories (
  product_id  uuid        NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  category_id uuid        NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, category_id)
);

CREATE INDEX IF NOT EXISTS idx_product_categories_cat ON public.product_categories (category_id);

-- 4. Media Library Metadata Table (stores paths & URLs only — no Base64)
CREATE TABLE IF NOT EXISTS public.media_assets (
  id         uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  bucket     text        NOT NULL DEFAULT 'site-media',
  path       text        NOT NULL,
  url        text        NOT NULL,
  filename   text        NOT NULL,
  alt_text   text        NOT NULL DEFAULT '',
  mime_type  text,
  size_bytes integer,
  width      integer,
  height     integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_media_assets_created_at ON public.media_assets (created_at DESC);

-- 5. Website Content Manager / Page Sections Table
CREATE TABLE IF NOT EXISTS public.page_sections (
  id               uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  page_key         text        NOT NULL,
  section_type     text        NOT NULL,
  title            text        NOT NULL DEFAULT '',
  subtitle         text        NOT NULL DEFAULT '',
  description      text        NOT NULL DEFAULT '',
  image_url        text,
  mobile_image_url text,
  button_text      text        NOT NULL DEFAULT '',
  button_url       text        NOT NULL DEFAULT '',
  bg_color         text        NOT NULL DEFAULT '#FFFFFF',
  text_align       text        NOT NULL DEFAULT 'left'
                               CHECK (text_align IN ('left', 'center', 'right')),
  image_position   text        NOT NULL DEFAULT 'right'
                               CHECK (image_position IN ('left', 'right', 'background', 'top')),
  desktop_layout   text        NOT NULL DEFAULT 'standard',
  mobile_layout    text        NOT NULL DEFAULT 'stacked',
  config           jsonb       NOT NULL DEFAULT '{}'::jsonb,
  sort_order       integer     NOT NULL DEFAULT 0,
  status           text        NOT NULL DEFAULT 'draft'
                               CHECK (status IN ('draft', 'published')),
  is_visible       boolean     NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_page_sections_lookup ON public.page_sections (page_key, status, is_visible, sort_order ASC);

-- 6. Featured Products Management Table
CREATE TABLE IF NOT EXISTS public.featured_products (
  id             uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  collection_key text        NOT NULL
                             CHECK (collection_key IN ('new_arrivals', 'best_sellers', 'trending', 'featured', 'recommendations')),
  product_id     uuid        NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sort_order     integer     NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (collection_key, product_id)
);

CREATE INDEX IF NOT EXISTS idx_featured_products_lookup ON public.featured_products (collection_key, sort_order ASC);

-- 7. Grants & Row Level Security (RLS)
GRANT SELECT ON public.categories         TO anon, authenticated;
GRANT SELECT ON public.product_categories TO anon, authenticated;
GRANT SELECT ON public.page_sections      TO anon, authenticated;
GRANT SELECT ON public.featured_products  TO anon, authenticated;
GRANT SELECT ON public.media_assets       TO anon, authenticated;

GRANT INSERT, UPDATE, DELETE ON public.categories         TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.product_categories TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.page_sections      TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.featured_products  TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.media_assets       TO authenticated;

ALTER TABLE public.categories         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_assets       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.page_sections      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.featured_products  ENABLE ROW LEVEL SECURITY;

-- Public read policies (only published/active content)
DROP POLICY IF EXISTS "Public can view active categories" ON public.categories;
CREATE POLICY "Public can view active categories"
  ON public.categories FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "Public can view product categories" ON public.product_categories;
CREATE POLICY "Public can view product categories"
  ON public.product_categories FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public can view published page sections" ON public.page_sections;
CREATE POLICY "Public can view published page sections"
  ON public.page_sections FOR SELECT TO anon, authenticated
  USING (status = 'published' AND is_visible = true);

DROP POLICY IF EXISTS "Public can view featured products" ON public.featured_products;
CREATE POLICY "Public can view featured products"
  ON public.featured_products FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public can view media assets" ON public.media_assets;
CREATE POLICY "Public can view media assets"
  ON public.media_assets FOR SELECT TO anon, authenticated
  USING (true);

-- Admin write policies
DROP POLICY IF EXISTS "Admins can manage categories" ON public.categories;
CREATE POLICY "Admins can manage categories"
  ON public.categories FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage product categories" ON public.product_categories;
CREATE POLICY "Admins can manage product categories"
  ON public.product_categories FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage media assets" ON public.media_assets;
CREATE POLICY "Admins can manage media assets"
  ON public.media_assets FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage page sections" ON public.page_sections;
CREATE POLICY "Admins can manage page sections"
  ON public.page_sections FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage featured products" ON public.featured_products;
CREATE POLICY "Admins can manage featured products"
  ON public.featured_products FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 8. Storage Bucket: site-media (for categories, banners, page sections & media library)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'site-media',
  'site-media',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public can view site media" ON storage.objects;
CREATE POLICY "Public can view site media"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'site-media');

DROP POLICY IF EXISTS "Admins can upload site media" ON storage.objects;
CREATE POLICY "Admins can upload site media"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'site-media' AND public.is_admin());

DROP POLICY IF EXISTS "Admins can update site media" ON storage.objects;
CREATE POLICY "Admins can update site media"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'site-media' AND public.is_admin())
  WITH CHECK (bucket_id = 'site-media' AND public.is_admin());

DROP POLICY IF EXISTS "Admins can delete site media" ON storage.objects;
CREATE POLICY "Admins can delete site media"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'site-media' AND public.is_admin());
