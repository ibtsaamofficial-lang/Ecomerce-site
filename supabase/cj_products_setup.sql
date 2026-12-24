-- =============================================================================
-- Skylo × CJdropshipping Product Import — Database Schema & RLS
-- =============================================================================
-- Review carefully before running in Supabase SQL Editor:
-- https://supabase.com/dashboard/project/hflokdmvuokaghipijcu/sql/new
--
-- Does NOT modify the existing `orders` table or checkout flow.
-- =============================================================================

-- 1. Authorized Admins Allowlist
-- Ensures ONLY explicitly approved admins (not any random signed-in user)
-- can import, edit, publish, or delete products.
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id    uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email      text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own admin status" ON public.admin_users;
CREATE POLICY "Users can read own admin status"
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- Helper function to check admin role inside RLS policies
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = auth.uid()
  );
$$;

-- 2. Products Table
CREATE TABLE IF NOT EXISTS public.products (
  id             uuid          DEFAULT gen_random_uuid() PRIMARY KEY,
  source         text          NOT NULL DEFAULT 'manual'
                               CHECK (source IN ('manual', 'cjdropshipping')),
  cj_pid         text          UNIQUE,
  sku            text,
  slug           text          UNIQUE NOT NULL,
  title          text          NOT NULL,
  description    text,
  category_key   text          NOT NULL DEFAULT 'accessories'
                               CHECK (category_key IN ('men', 'women', 'footwear', 'accessories')),
  category_name  text,
  brand          text          NOT NULL DEFAULT 'Skylo',
  images         jsonb         NOT NULL DEFAULT '[]'::jsonb,
  thumbnail_url  text,
  supplier_price numeric(10,2) NOT NULL DEFAULT 0 CHECK (supplier_price >= 0),
  selling_price  numeric(10,2) NOT NULL DEFAULT 0 CHECK (selling_price >= 0),
  currency       text          NOT NULL DEFAULT 'USD',
  in_stock       boolean       NOT NULL DEFAULT true,
  status         text          NOT NULL DEFAULT 'draft'
                               CHECK (status IN ('draft', 'published', 'archived')),
  created_at     timestamptz   NOT NULL DEFAULT now(),
  updated_at     timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_status       ON public.products (status);
CREATE INDEX IF NOT EXISTS idx_products_category_key ON public.products (category_key);
CREATE INDEX IF NOT EXISTS idx_products_cj_pid       ON public.products (cj_pid);
CREATE INDEX IF NOT EXISTS idx_products_created_at   ON public.products (created_at DESC);

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view published products" ON public.products;
CREATE POLICY "Public can view published products"
  ON public.products
  FOR SELECT
  TO anon, authenticated
  USING (status = 'published');

DROP POLICY IF EXISTS "Admins can manage all products" ON public.products;
CREATE POLICY "Admins can manage all products"
  ON public.products
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 3. Product Variants Table
CREATE TABLE IF NOT EXISTS public.product_variants (
  id             uuid          DEFAULT gen_random_uuid() PRIMARY KEY,
  product_id     uuid          NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  cj_vid         text          UNIQUE,
  cj_sku         text,
  name           text          NOT NULL,
  image_url      text,
  supplier_price numeric(10,2) NOT NULL DEFAULT 0 CHECK (supplier_price >= 0),
  selling_price  numeric(10,2) CHECK (selling_price IS NULL OR selling_price >= 0),
  in_stock       boolean       NOT NULL DEFAULT true,
  created_at     timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON public.product_variants (product_id);
CREATE INDEX IF NOT EXISTS idx_product_variants_cj_vid     ON public.product_variants (cj_vid);

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view published product variants" ON public.product_variants;
CREATE POLICY "Public can view published product variants"
  ON public.product_variants
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.products p
      WHERE p.id = product_variants.product_id
        AND p.status = 'published'
    )
  );

DROP POLICY IF EXISTS "Admins can manage all product variants" ON public.product_variants;
CREATE POLICY "Admins can manage all product variants"
  ON public.product_variants
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- =============================================================================
-- STEP AFTER RUNNING: Add your admin Auth user to public.admin_users
-- Replace the email below with your exact Supabase Auth admin email:
-- =============================================================================
-- INSERT INTO public.admin_users (user_id, email)
-- SELECT id, email FROM auth.users
-- WHERE email = 'ibtsaamofficial@gmail.com'
-- ON CONFLICT (user_id) DO NOTHING;
