/**
 * Skylo — Supabase Edge Function: `cj-api`
 *
 * Official CJdropshipping API v2.0 server-side proxy & product importer.
 * - Keeps CJ_API_KEY and CJ-Access-Token strictly on the server.
 * - Verifies caller JWT and checks public.admin_users allowlist for every action.
 * - Supports: ping | search | detail | import
 * - Intentionally does NOT place orders or enable automatic fulfillment.
 *
 * Required Supabase Edge Function Secrets:
 *   - CJ_API_KEY                 (already saved by user)
 *   - SUPABASE_URL               (provided automatically by Supabase)
 *   - SUPABASE_SERVICE_ROLE_KEY  (provided automatically by Supabase)
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CJ_BASE = 'https://developers.cjdropshipping.com/api2.0/v1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// In-memory access token cache (CJ tokens are valid ~180 days; cached per isolate)
let cachedToken: { value: string; expiresAt: number } | null = null;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function slugify(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function parsePrice(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, val);
  const str = String(val ?? '').trim();
  if (!str) return 0;
  // CJ sometimes returns ranges like "5.20 -- 9.80"
  const match = str.match(/[\d]+(?:\.[\d]+)?/);
  return match ? Math.max(0, parseFloat(match[0])) : 0;
}

function normalizeImages(product: Record<string, unknown>): string[] {
  const out: string[] = [];
  const add = (u: unknown) => {
    const s = String(u ?? '').trim();
    if (s && /^https?:\/\//i.test(s) && !out.includes(s)) out.push(s);
  };

  add(product.productImage);
  add(product.bigImage);

  const rawSet = product.productImageSet;
  if (Array.isArray(rawSet)) {
    rawSet.forEach(add);
  } else if (typeof rawSet === 'string' && rawSet.trim()) {
    try {
      const parsed = JSON.parse(rawSet);
      if (Array.isArray(parsed)) parsed.forEach(add);
    } catch {
      rawSet.split(',').forEach(add);
    }
  }

  return out;
}

function stripHtmlSummary(html: string): string {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Retrieve CJ-Access-Token using server-only CJ_API_KEY secret.
 * Official endpoint: POST /api2.0/v1/authentication/getAccessToken
 */
async function getCjAccessToken(): Promise<string> {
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
    const msg = payload?.message || `CJ auth failed (HTTP ${res.status})`;
    throw new Error(msg);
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

async function cjGet(path: string, params: Record<string, string | number | undefined>) {
  const token = await getCjAccessToken();
  const url = new URL(`${CJ_BASE}${path}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      url.searchParams.set(k, String(v));
    }
  }

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: { 'CJ-Access-Token': token },
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload || payload.code !== 200) {
    // Clear cached token on auth error so next call refreshes
    if (payload?.code === 1600001 || payload?.code === 1600002 || res.status === 401) {
      cachedToken = null;
    }
    throw new Error(payload?.message || `CJ API request failed (HTTP ${res.status})`);
  }
  return payload.data;
}

function normalizeSearchResponse(data: Record<string, unknown>, page: number, size: number) {
  let rawList: Record<string, unknown>[] = [];
  let total = 0;

  if (Array.isArray(data?.content)) {
    const first = data.content[0] as Record<string, unknown> | undefined;
    if (first && Array.isArray(first.productList)) {
      rawList = first.productList as Record<string, unknown>[];
      total = Number(data.totalRecords ?? first.totalRecords ?? rawList.length);
    } else {
      rawList = data.content as Record<string, unknown>[];
      total = Number(data.totalRecords ?? rawList.length);
    }
  } else if (data?.content && typeof data.content === 'object') {
    const contentObj = data.content as Record<string, unknown>;
    if (Array.isArray(contentObj.productList)) {
      rawList = contentObj.productList as Record<string, unknown>[];
    }
    total = Number(contentObj.totalCount ?? contentObj.totalRecords ?? rawList.length);
  } else if (Array.isArray(data?.list)) {
    rawList = data.list as Record<string, unknown>[];
    total = Number(data.total ?? rawList.length);
  }

  const products = rawList.map((p) => ({
    pid: String(p.id ?? p.pid ?? ''),
    sku: String(p.sku ?? p.productSku ?? ''),
    name: String(p.nameEn ?? p.productNameEn ?? p.name ?? 'Untitled Product'),
    image: String(p.bigImage ?? p.productImage ?? ''),
    supplierPrice: parsePrice(p.sellPrice ?? p.nowPrice),
    supplierPriceRaw: String(p.sellPrice ?? ''),
    categoryName: String(p.threeCategoryName ?? p.twoCategoryName ?? p.categoryName ?? ''),
  })).filter((p) => Boolean(p.pid));

  return { products, page, size, total };
}

function normalizeProductDetail(data: Record<string, unknown>) {
  const images = normalizeImages(data);
  const rawVariants = Array.isArray(data.variants)
    ? (data.variants as Record<string, unknown>[])
    : [];

  const variants = rawVariants.map((v) => ({
    cj_vid: String(v.vid ?? ''),
    cj_sku: String(v.variantSku ?? ''),
    name: String(v.variantNameEn ?? v.variantName ?? v.variantKey ?? 'Default Variant'),
    image_url: String(v.variantImage ?? images[0] ?? ''),
    supplier_price: parsePrice(v.variantSellPrice ?? v.variantPrice ?? v.sellPrice ?? data.sellPrice),
    in_stock: true,
  })).filter((v) => Boolean(v.cj_vid));

  const basePrice = parsePrice(data.sellPrice) ||
    (variants.length > 0 ? Math.min(...variants.map((v) => v.supplier_price).filter((n) => n > 0)) : 0);

  return {
    pid: String(data.pid ?? ''),
    sku: String(data.productSku ?? ''),
    name: String(data.productNameEn ?? data.productName ?? 'Untitled Product'),
    description: stripHtmlSummary(String(data.description ?? '')),
    categoryName: String(data.categoryName ?? ''),
    images,
    thumbnailUrl: images[0] || '',
    supplierPrice: Number.isFinite(basePrice) ? basePrice : 0,
    supplierPriceRaw: String(data.sellPrice ?? ''),
    variants,
  };
}

/**
 * Verify caller is authenticated AND listed in public.admin_users.
 */
async function requireAdminUser(req: Request) {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Supabase server environment variables are missing.');
  }

  const authHeader = req.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Missing Authorization bearer token.' };
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userErr } = await adminClient.auth.getUser(token);
  if (userErr || !userData?.user) {
    return { ok: false, status: 401, error: 'Invalid or expired admin session.' };
  }

  const { data: adminRow, error: adminErr } = await adminClient
    .from('admin_users')
    .select('user_id')
    .eq('user_id', userData.user.id)
    .maybeSingle();

  if (adminErr) {
    return { ok: false, status: 500, error: `Admin check failed: ${adminErr.message}` };
  }
  if (!adminRow) {
    return { ok: false, status: 403, error: 'Forbidden: account is not authorized as a Skylo admin.' };
  }

  return { ok: true, adminClient, user: userData.user };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed. Use POST.' }, 405);
  }

  try {
    // 1. Parse request body
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const action = String(body.action || 'ping').toLowerCase();

    // 2. Enforce admin auth on all actions (ping allowed to verify connectivity for admins)
    const auth = await requireAdminUser(req);
    if (!auth.ok || !auth.adminClient) {
      return jsonResponse({ error: auth.error }, auth.status || 401);
    }

    // 3. Action: Connection Test
    if (action === 'ping') {
      await getCjAccessToken();
      return jsonResponse({ ok: true, message: 'CJdropshipping API connection verified.' });
    }

    // 4. Action: Search CJ products via official GET /api2.0/v1/product/listV2
    if (action === 'search') {
      const keyword = String(body.keyword ?? '').trim().slice(0, 200);
      const page = Math.min(1000, Math.max(1, Number(body.page) || 1));
      const size = Math.min(50, Math.max(1, Number(body.size) || 12));

      const data = await cjGet('/product/listV2', {
        keyWord: keyword || undefined,
        page,
        size,
      });

      const normalized = normalizeSearchResponse((data || {}) as Record<string, unknown>, page, size);
      return jsonResponse({ ok: true, ...normalized });
    }

    // 5. Action: Product Detail via official GET /api2.0/v1/product/query
    if (action === 'detail') {
      const pid = String(body.pid ?? '').trim();
      if (!pid) return jsonResponse({ error: 'Missing required parameter: pid' }, 400);

      const data = await cjGet('/product/query', { pid });
      if (!data) return jsonResponse({ error: 'Product not found on CJdropshipping.' }, 404);

      const detail = normalizeProductDetail(data as Record<string, unknown>);
      return jsonResponse({ ok: true, product: detail });
    }

    // 6. Action: Import single CJ product (server fetches authoritative data from CJ)
    if (action === 'import') {
      const pid = String(body.pid ?? '').trim();
      if (!pid) return jsonResponse({ error: 'Missing required parameter: pid' }, 400);

      const sellingPrice = parseFloat(String(body.sellingPrice ?? ''));
      if (!Number.isFinite(sellingPrice) || sellingPrice <= 0) {
        return jsonResponse({ error: 'Please provide a valid Skylo selling price greater than 0.' }, 400);
      }

      const allowedCategories = ['men', 'women', 'footwear', 'accessories'];
      const categoryKey = allowedCategories.includes(String(body.categoryKey))
        ? String(body.categoryKey)
        : 'accessories';

      const status = body.status === 'published' ? 'published' : 'draft';
      const variantPrices = (body.variantPrices && typeof body.variantPrices === 'object')
        ? (body.variantPrices as Record<string, unknown>)
        : {};

      // Fetch fresh authoritative product details from CJ
      const rawDetail = await cjGet('/product/query', { pid });
      if (!rawDetail) return jsonResponse({ error: 'Product not found on CJdropshipping.' }, 404);

      const detail = normalizeProductDetail(rawDetail as Record<string, unknown>);

      const title = String(body.title ?? '').trim() || detail.name;
      const description = String(body.description ?? '').trim() || detail.description;
      const baseSlug = slugify(title) || `cj-${pid.slice(0, 8).toLowerCase()}`;
      const slug = `${baseSlug}-${pid.slice(-6).toLowerCase().replace(/[^a-z0-9]/g, '')}`;

      // Upsert product (prevents duplicates on re-import using unique cj_pid)
      const { data: savedProduct, error: prodErr } = await auth.adminClient
        .from('products')
        .upsert(
          {
            source: 'cjdropshipping',
            cj_pid: detail.pid,
            sku: detail.sku || null,
            slug,
            title,
            description: description || null,
            category_key: categoryKey,
            category_name: detail.categoryName || null,
            brand: 'Skylo',
            images: detail.images,
            thumbnail_url: detail.thumbnailUrl || null,
            supplier_price: Number(detail.supplierPrice.toFixed(2)),
            selling_price: Number(sellingPrice.toFixed(2)),
            currency: 'USD',
            in_stock: true,
            status,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'cj_pid' }
        )
        .select()
        .single();

      if (prodErr || !savedProduct) {
        throw new Error(`Failed to save product: ${prodErr?.message || 'Unknown DB error'}`);
      }

      // Upsert variants if present
      let variantsSaved = 0;
      if (detail.variants.length > 0) {
        const variantRows = detail.variants.map((v) => {
          const customPriceRaw = variantPrices[v.cj_vid];
          const customPrice = customPriceRaw !== undefined && customPriceRaw !== ''
            ? parseFloat(String(customPriceRaw))
            : null;
          return {
            product_id: savedProduct.id,
            cj_vid: v.cj_vid,
            cj_sku: v.cj_sku || null,
            name: v.name,
            image_url: v.image_url || null,
            supplier_price: Number(v.supplier_price.toFixed(2)),
            selling_price: customPrice !== null && Number.isFinite(customPrice) && customPrice > 0
              ? Number(customPrice.toFixed(2))
              : null,
            in_stock: v.in_stock,
          };
        });

        const { error: varErr } = await auth.adminClient
          .from('product_variants')
          .upsert(variantRows, { onConflict: 'cj_vid' });

        if (varErr) {
          throw new Error(`Product saved, but variants failed: ${varErr.message}`);
        }
        variantsSaved = variantRows.length;
      }

      return jsonResponse({
        ok: true,
        product: savedProduct,
        variantsCount: variantsSaved,
        message: status === 'published'
          ? 'Product imported and published.'
          : 'Product imported as draft.',
      });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    return jsonResponse({ ok: false, error: message }, 500);
  }
});
