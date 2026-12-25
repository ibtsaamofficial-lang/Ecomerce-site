/**
 * Skylo — Shared CJdropshipping API v2.0 & Admin Auth Helpers
 * Used by: cj-submit-order, cj-sync-tracking
 * Never import this in frontend code — server-side Edge Functions only.
 */

import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const CJ_BASE = 'https://developers.cjdropshipping.com/api2.0/v1';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

let cachedToken: { value: string; expiresAt: number } | null = null;

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function createServiceClient(): SupabaseClient {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars.');
  }
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireAdminUser(req: Request) {
  const authHeader = req.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return { ok: false as const, status: 401, error: 'Missing Authorization bearer token.' };
  }

  const adminClient = createServiceClient();
  const { data: userData, error: userErr } = await adminClient.auth.getUser(token);
  if (userErr || !userData?.user) {
    return { ok: false as const, status: 401, error: 'Invalid or expired admin session.' };
  }

  const { data: adminRow, error: adminErr } = await adminClient
    .from('admin_users')
    .select('user_id')
    .eq('user_id', userData.user.id)
    .maybeSingle();

  if (adminErr) {
    return { ok: false as const, status: 500, error: `Admin verification failed: ${adminErr.message}` };
  }
  if (!adminRow) {
    return { ok: false as const, status: 403, error: 'Forbidden: account is not an authorized Skylo admin.' };
  }

  return { ok: true as const, adminClient, user: userData.user };
}

export async function getCjAccessToken(): Promise<string> {
  const now = Date.now();
  if (cachedToken && cachedToken.expiresAt > now + 60_000) {
    return cachedToken.value;
  }

  const apiKey = Deno.env.get('CJ_API_KEY');
  if (!apiKey) {
    throw new Error('Server secret CJ_API_KEY is not configured.');
  }

  const res = await fetch(`${CJ_BASE}/authentication/getAccessToken`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey }),
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload || payload.code !== 200 || !payload.data?.accessToken) {
    throw new Error(payload?.message || `CJ auth failed (HTTP ${res.status})`);
  }

  const expiryMs = payload.data.accessTokenExpiryDate
    ? Date.parse(payload.data.accessTokenExpiryDate)
    : now + 24 * 60 * 60 * 1000;

  cachedToken = {
    value: payload.data.accessToken,
    expiresAt: Number.isFinite(expiryMs) ? expiryMs : now + 24 * 60 * 60 * 1000,
  };

  return cachedToken.value;
}

export async function cjRequest(
  method: 'GET' | 'POST',
  path: string,
  options: { params?: Record<string, string | number | undefined>; body?: unknown } = {}
) {
  const token = await getCjAccessToken();
  const url = new URL(`${CJ_BASE}${path}`);
  if (options.params) {
    for (const [k, v] of Object.entries(options.params)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const res = await fetch(url.toString(), {
    method,
    headers: {
      'CJ-Access-Token': token,
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(method === 'POST' && options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload || payload.code !== 200) {
    if (payload?.code === 1600001 || payload?.code === 1600002 || res.status === 401) {
      cachedToken = null;
    }
    const err = new Error(payload?.message || `CJ API error (HTTP ${res.status})`) as Error & {
      code?: number;
      status?: number;
      payload?: unknown;
    };
    err.code = payload?.code;
    err.status = res.status;
    err.payload = payload;
    throw err;
  }
  return payload.data;
}

export function isValidUuid(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}
