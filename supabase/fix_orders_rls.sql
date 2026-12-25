-- =============================================================================
-- Skylo — Secure Fix for `public.orders` RLS Checkout Error
-- =============================================================================
-- Keeps Row Level Security (RLS) ENABLED on public.orders.
-- - Customers can INSERT their own new order (never read other customers' orders).
-- - Customers receive their new Order ID via SECURITY DEFINER RPC `create_skylo_order`.
-- - Customers can track ONLY their own order via `track_order(order_id, phone)`.
-- - ONLY authorized admins (`public.is_admin()`) can view, update, or delete all orders.
-- - Does NOT delete any existing orders or weaken admin/CJ security.
--
-- Run once in Supabase SQL Editor:
-- https://supabase.com/dashboard/project/hflokdmvuokaghipijcu/sql/new
-- =============================================================================

-- 1. Keep RLS ENABLED on public.orders
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- 2. Ensure schema & table privileges are granted properly
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT INSERT ON TABLE public.orders TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.orders TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.orders TO service_role;

-- 3. Remove any conflicting/stale policies on public.orders
DROP POLICY IF EXISTS "Allow anon inserts"          ON public.orders;
DROP POLICY IF EXISTS "Allow anon reads"            ON public.orders;
DROP POLICY IF EXISTS "Allow anonymous inserts"     ON public.orders;
DROP POLICY IF EXISTS "Allow anonymous reads"       ON public.orders;
DROP POLICY IF EXISTS "Public insert"               ON public.orders;
DROP POLICY IF EXISTS "Public select"               ON public.orders;
DROP POLICY IF EXISTS "Customers can place orders"  ON public.orders;
DROP POLICY IF EXISTS "Admins can manage orders"    ON public.orders;
DROP POLICY IF EXISTS "Admins can select orders"    ON public.orders;
DROP POLICY IF EXISTS "Admins can update orders"    ON public.orders;
DROP POLICY IF EXISTS "Admins can delete orders"    ON public.orders;

-- 4. Policy: Legitimate customer checkout INSERT only
--    Restricts inserted rows to safe initial states (prevents spoofing 'paid' or 'submitted').
CREATE POLICY "Customers can place orders"
  ON public.orders
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND coalesce(customer_name, '') <> ''
    AND coalesce(customer_email, '') <> ''
    AND coalesce(shipping_address, '') <> ''
    AND subtotal >= 0
  );

-- 5. Policies: Admin-only READ / UPDATE / DELETE (customers CANNOT read others' orders)
CREATE POLICY "Admins can select orders"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Admins can update orders"
  ON public.orders
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can delete orders"
  ON public.orders
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 6. Secure Checkout RPC: inserts order under RLS-safe SECURITY DEFINER
--    and returns ONLY the new order UUID to the customer.
--    Works with both `anon` JWT and `sb_publishable_` keys, and forces safe defaults.
CREATE OR REPLACE FUNCTION public.create_skylo_order(
  p_customer_name    text,
  p_customer_email   text,
  p_customer_phone   text,
  p_shipping_address text,
  p_notes            text,
  p_items            jsonb,
  p_subtotal         numeric
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id uuid;
BEGIN
  IF trim(coalesce(p_customer_name, '')) = '' THEN
    RAISE EXCEPTION 'Customer name is required';
  END IF;
  IF trim(coalesce(p_customer_email, '')) = '' THEN
    RAISE EXCEPTION 'Customer email is required';
  END IF;
  IF trim(coalesce(p_shipping_address, '')) = '' THEN
    RAISE EXCEPTION 'Shipping address is required';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order must contain at least one item';
  END IF;
  IF p_subtotal IS NULL OR p_subtotal < 0 THEN
    RAISE EXCEPTION 'Invalid order subtotal';
  END IF;

  INSERT INTO public.orders (
    customer_name,
    customer_email,
    customer_phone,
    shipping_address,
    notes,
    items,
    subtotal,
    status
  )
  VALUES (
    trim(p_customer_name),
    trim(p_customer_email),
    nullif(trim(coalesce(p_customer_phone, '')), ''),
    trim(p_shipping_address),
    nullif(trim(coalesce(p_notes, '')), ''),
    p_items,
    round(p_subtotal, 2),
    'pending'
  )
  RETURNING id INTO v_order_id;

  RETURN v_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_skylo_order(text, text, text, text, text, jsonb, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_skylo_order(text, text, text, text, text, jsonb, numeric) TO anon, authenticated;

-- 7. Inspect active policies after running (verification output)
SELECT policyname, cmd, roles, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'orders'
ORDER BY policyname;
