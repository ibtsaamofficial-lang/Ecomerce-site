-- =============================================================================
-- Skylo — Product Management & Supabase Storage Migration
-- =============================================================================
-- Safe, idempotent migration. Does NOT drop existing tables or weaken RLS.
-- Run in Supabase SQL Editor:
-- https://supabase.com/dashboard/project/hflokdmvuokaghipijcu/sql/new
-- =============================================================================

-- 1. Optional columns for manual products & merchandising
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS compare_at_price numeric(10,2) CHECK (compare_at_price IS NULL OR compare_at_price >= 0),
  ADD COLUMN IF NOT EXISTS stock_quantity   integer       NOT NULL DEFAULT 10 CHECK (stock_quantity >= 0),
  ADD COLUMN IF NOT EXISTS is_featured      boolean       NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sizes            jsonb         NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS colors           jsonb         NOT NULL DEFAULT '[]'::jsonb;

-- 2. Public-read / Admin-write Supabase Storage bucket for product images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880, -- 5 MB max per image
  ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

-- 3. Storage RLS Policies
DROP POLICY IF EXISTS "Public can view product images"     ON storage.objects;
DROP POLICY IF EXISTS "Admins can upload product images"   ON storage.objects;
DROP POLICY IF EXISTS "Admins can update product images"   ON storage.objects;
DROP POLICY IF EXISTS "Admins can delete product images"   ON storage.objects;

CREATE POLICY "Public can view product images"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'product-images');

CREATE POLICY "Admins can upload product images"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'product-images' AND public.is_admin());

CREATE POLICY "Admins can update product images"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'product-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'product-images' AND public.is_admin());

CREATE POLICY "Admins can delete product images"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'product-images' AND public.is_admin());
