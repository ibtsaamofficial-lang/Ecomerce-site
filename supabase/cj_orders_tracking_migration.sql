-- =============================================================================
-- Skylo × CJdropshipping — Orders, Payment & Tracking Migration
-- =============================================================================
-- Safe, idempotent migration. Does NOT drop or replace existing tables.
-- Run in Supabase SQL Editor:
-- https://supabase.com/dashboard/project/hflokdmvuokaghipijcu/sql/new
-- =============================================================================

-- 1. Add missing CJ & Payment columns to public.orders (safe IF NOT EXISTS)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_method        text        NOT NULL DEFAULT 'cod'
                                                 CHECK (payment_method IN ('cod', 'online')),
  ADD COLUMN IF NOT EXISTS payment_status        text        NOT NULL DEFAULT 'unpaid'
                                                 CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'failed', 'refunded')),
  ADD COLUMN IF NOT EXISTS admin_approved        boolean     NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cj_order_id           text,
  ADD COLUMN IF NOT EXISTS cj_submission_status  text        NOT NULL DEFAULT 'not_submitted'
                                                 CHECK (cj_submission_status IN ('not_submitted', 'submitting', 'submitted', 'failed')),
  ADD COLUMN IF NOT EXISTS cj_submitted_at       timestamptz,
  ADD COLUMN IF NOT EXISTS cj_last_error         text,
  ADD COLUMN IF NOT EXISTS cj_fulfillment_status text,
  ADD COLUMN IF NOT EXISTS cj_tracking_number    text,
  ADD COLUMN IF NOT EXISTS cj_shipping_carrier   text,
  ADD COLUMN IF NOT EXISTS cj_tracking_events    jsonb       NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS cj_last_sync_at       timestamptz,
  ADD COLUMN IF NOT EXISTS shipping_country_code text        NOT NULL DEFAULT 'PK',
  ADD COLUMN IF NOT EXISTS shipping_province     text,
  ADD COLUMN IF NOT EXISTS shipping_city         text,
  ADD COLUMN IF NOT EXISTS shipping_zip          text;

-- Ensure unique CJ order ID when present (prevents duplicate references)
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_cj_order_id_unique
  ON public.orders (cj_order_id)
  WHERE cj_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_cj_submission_status  ON public.orders (cj_submission_status);
CREATE INDEX IF NOT EXISTS idx_orders_cj_fulfillment_status ON public.orders (cj_fulfillment_status);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status        ON public.orders (payment_status);
CREATE INDEX IF NOT EXISTS idx_orders_cj_tracking_number    ON public.orders (cj_tracking_number);

-- 2. Audit log table for every CJ order submission & tracking sync attempt
CREATE TABLE IF NOT EXISTS public.cj_audit_logs (
  id              uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  order_id        uuid        REFERENCES public.orders(id) ON DELETE CASCADE,
  action          text        NOT NULL CHECK (action IN ('submit_order', 'sync_tracking')),
  status          text        NOT NULL CHECK (status IN ('started', 'success', 'failed', 'skipped')),
  actor_user_id   uuid,
  cj_order_id     text,
  request_payload jsonb,
  response_body   jsonb,
  error_message   text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cj_audit_logs_order_id   ON public.cj_audit_logs (order_id);
CREATE INDEX IF NOT EXISTS idx_cj_audit_logs_action     ON public.cj_audit_logs (action);
CREATE INDEX IF NOT EXISTS idx_cj_audit_logs_created_at ON public.cj_audit_logs (created_at DESC);

ALTER TABLE public.cj_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read CJ audit logs" ON public.cj_audit_logs;
CREATE POLICY "Admins can read CJ audit logs"
  ON public.cj_audit_logs
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- 3. Update secure customer tracking RPC so it returns carrier, tracking number,
--    fulfillment status, and timeline — ONLY when BOTH Order ID and Phone match.
DROP FUNCTION IF EXISTS public.track_order(text, text);
CREATE OR REPLACE FUNCTION public.track_order(p_order_id text, p_phone text)
RETURNS TABLE (
  id                    uuid,
  customer_name         text,
  customer_phone        text,
  items                 jsonb,
  subtotal              numeric,
  status                text,
  payment_method        text,
  payment_status        text,
  cj_fulfillment_status text,
  cj_tracking_number    text,
  cj_shipping_carrier   text,
  cj_tracking_events    jsonb,
  cj_last_sync_at       timestamptz,
  created_at            timestamptz,
  updated_at            timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    o.id,
    o.customer_name,
    o.customer_phone,
    o.items,
    o.subtotal,
    o.status,
    o.payment_method,
    o.payment_status,
    o.cj_fulfillment_status,
    o.cj_tracking_number,
    o.cj_shipping_carrier,
    o.cj_tracking_events,
    o.cj_last_sync_at,
    o.created_at,
    o.updated_at
  FROM public.orders o
  WHERE (
    lower(o.id::text) = lower(trim(both '#' from trim(p_order_id)))
    OR (
      length(trim(both '#' from trim(p_order_id))) >= 8
      AND lower(o.id::text) LIKE lower(trim(both '#' from trim(p_order_id))) || '%'
    )
  )
  AND right(regexp_replace(coalesce(o.customer_phone, ''), '\D', '', 'g'), 10)
    = right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)
  AND length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 7
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.track_order(text, text) TO anon, authenticated;

-- 4. Atomic lock RPC for duplicate-safe CJ order submission
-- Transitions cj_submission_status from ('not_submitted' | 'failed') -> 'submitting'
-- in a single atomic UPDATE so double-clicks cannot submit duplicate CJ orders.
CREATE OR REPLACE FUNCTION public.claim_order_for_cj_submission(p_order_id uuid)
RETURNS SETOF public.orders
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.orders
  SET
    cj_submission_status = 'submitting',
    cj_last_error = NULL,
    updated_at = now()
  WHERE id = p_order_id
    AND cj_order_id IS NULL
    AND cj_submission_status IN ('not_submitted', 'failed')
  RETURNING *;
$$;

REVOKE ALL ON FUNCTION public.claim_order_for_cj_submission(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_order_for_cj_submission(uuid) TO service_role;
