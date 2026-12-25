/**
 * Skylo — Supabase Edge Function: `cj-submit-order`
 *
 * Manually submits ONE approved/eligible Skylo order to CJdropshipping.
 * Uses official CJ API v2.0: POST /api2.0/v1/shopping/order/createOrderV2
 *
 * Security & Duplicate Protection:
 * - Admin-only (JWT + public.admin_users check).
 * - Atomic state transition via RPC `claim_order_for_cj_submission` prevents double-click duplicates.
 * - Never trusts browser-supplied prices, cj_pid, or cj_vid — always verifies from Supabase tables.
 * - payType = "3" creates the order in CJ without auto-charging balance.
 * - Records every attempt in `public.cj_audit_logs`.
 */

import {
  cjRequest,
  corsHeaders,
  isValidUuid,
  jsonResponse,
  requireAdminUser,
} from '../_shared/cj.ts';

interface ResolvedItem {
  title: string;
  cj_pid: string;
  cj_vid: string;
  quantity: number;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed. Use POST.' }, 405);
  }

  const auth = await requireAdminUser(req);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  const { adminClient, user } = auth;
  let claimedOrderId: string | null = null;

  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const orderId = String(body.orderId ?? '').trim();
    const logisticName = String(body.logisticName ?? '').trim() || undefined;
    const approveCod = Boolean(body.approveCod);

    if (!isValidUuid(orderId)) {
      return jsonResponse({ error: 'Invalid orderId. Must be a valid UUID.' }, 400);
    }

    // 1. Fetch authoritative order row before claiming
    const { data: existingOrder, error: fetchErr } = await adminClient
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .maybeSingle();

    if (fetchErr || !existingOrder) {
      return jsonResponse({ error: 'Order not found.' }, 404);
    }

    // Reject if already submitted or currently submitting
    if (existingOrder.cj_order_id || existingOrder.cj_submission_status === 'submitted') {
      return jsonResponse({
        error: `Order already submitted to CJ (CJ Order ID: ${existingOrder.cj_order_id || 'unknown'}).`,
      }, 409);
    }
    if (existingOrder.cj_submission_status === 'submitting') {
      return jsonResponse({
        error: 'Order submission is already in progress. Please wait and refresh.',
      }, 409);
    }
    if (existingOrder.status === 'cancelled') {
      return jsonResponse({ error: 'Cannot submit a cancelled order to CJ.' }, 400);
    }

    // 2. Payment eligibility validation
    const paymentMethod = String(existingOrder.payment_method || 'cod').toLowerCase();
    const paymentStatus = String(existingOrder.payment_status || 'unpaid').toLowerCase();

    if (paymentMethod === 'online' && paymentStatus !== 'paid') {
      return jsonResponse({
        error: `Online order cannot be sent to CJ until payment is verified as paid (current status: ${paymentStatus}).`,
      }, 400);
    }

    const isCodApproved = existingOrder.admin_approved === true ||
      existingOrder.status === 'confirmed' ||
      approveCod === true;

    if (paymentMethod === 'cod' && !isCodApproved) {
      return jsonResponse({
        error: 'COD order requires admin approval before submitting to CJ.',
      }, 400);
    }

    // 3. Recipient & shipping address validation
    const shippingName = String(existingOrder.customer_name || '').trim();
    const shippingPhone = String(existingOrder.customer_phone || '').trim();
    const shippingAddress = String(existingOrder.shipping_address || '').trim();

    if (!shippingName || !shippingPhone || !shippingAddress) {
      return jsonResponse({
        error: 'Incomplete shipping details. Recipient name, phone number, and shipping address are all required.',
      }, 400);
    }

    // 4. Authoritative CJ product & variant verification from Supabase DB
    const rawItems = Array.isArray(existingOrder.items) ? existingOrder.items : [];
    if (rawItems.length === 0) {
      return jsonResponse({ error: 'Order contains no items.' }, 400);
    }

    const resolvedItems: ResolvedItem[] = [];

    for (const raw of rawItems) {
      const item = raw as Record<string, unknown>;
      const qty = Math.max(1, Math.floor(Number(item.qty ?? item.quantity ?? 1)));
      const title = String(item.title || '').trim();

      // Lookup product in DB by product_db_id -> cj_pid -> sku -> exact title
      let productRow: Record<string, unknown> | null = null;

      if (item.product_db_id && isValidUuid(String(item.product_db_id))) {
        const { data } = await adminClient
          .from('products')
          .select('id, cj_pid, title, source')
          .eq('id', String(item.product_db_id))
          .maybeSingle();
        productRow = data;
      }

      if (!productRow && item.cj_pid) {
        const { data } = await adminClient
          .from('products')
          .select('id, cj_pid, title, source')
          .eq('cj_pid', String(item.cj_pid))
          .maybeSingle();
        productRow = data;
      }

      if (!productRow && title) {
        const { data } = await adminClient
          .from('products')
          .select('id, cj_pid, title, source')
          .eq('title', title)
          .maybeSingle();
        productRow = data;
      }

      if (!productRow || !productRow.cj_pid) {
        return jsonResponse({
          error: `Product "${title || 'Unknown'}" is not linked to a valid CJdropshipping product ID in Supabase.`,
        }, 400);
      }

      // Resolve authoritative variant from public.product_variants
      let variantQuery = adminClient
        .from('product_variants')
        .select('cj_vid, name')
        .eq('product_id', String(productRow.id));

      if (item.cj_vid) {
        variantQuery = variantQuery.eq('cj_vid', String(item.cj_vid));
      } else if (item.variant_name || item.size) {
        variantQuery = variantQuery.eq('name', String(item.variant_name || item.size));
      }

      const { data: variantRows } = await variantQuery.limit(1);
      let cjVid = variantRows?.[0]?.cj_vid ? String(variantRows[0].cj_vid) : '';

      if (!cjVid) {
        // Fallback to first valid variant for this product if only 1 exists
        const { data: allVars } = await adminClient
          .from('product_variants')
          .select('cj_vid')
          .eq('product_id', String(productRow.id))
          .limit(2);
        if (allVars && allVars.length === 1 && allVars[0].cj_vid) {
          cjVid = String(allVars[0].cj_vid);
        }
      }

      if (!cjVid) {
        return jsonResponse({
          error: `Product "${String(productRow.title)}" does not have a valid CJ variant ID (vid) matched in Supabase.`,
        }, 400);
      }

      resolvedItems.push({
        title: String(productRow.title),
        cj_pid: String(productRow.cj_pid),
        cj_vid: cjVid,
        quantity: qty,
      });
    }

    // 5. Atomic lock — guarantees double-click cannot create duplicate CJ orders
    const { data: claimedRows, error: claimErr } = await adminClient
      .rpc('claim_order_for_cj_submission', { p_order_id: orderId });

    if (claimErr || !Array.isArray(claimedRows) || claimedRows.length === 0) {
      return jsonResponse({
        error: 'Order could not be locked for submission (it may already be submitted or in progress).',
      }, 409);
    }
    claimedOrderId = orderId;

    // 6. Save admin approval for COD if requested during confirmation
    if (paymentMethod === 'cod' && approveCod) {
      await adminClient
        .from('orders')
        .update({ admin_approved: true, status: existingOrder.status === 'pending' ? 'confirmed' : existingOrder.status })
        .eq('id', orderId);
    }

    // 7. Build CJ createOrderV2 payload (payType = "3" = create only, no auto balance deduction)
    const addressParts = shippingAddress.split(',').map((s) => s.trim()).filter(Boolean);
    const derivedCity = String(existingOrder.shipping_city || addressParts[addressParts.length - 2] || 'Islamabad');
    const derivedProvince = String(existingOrder.shipping_province || derivedCity);
    const derivedCountryCode = String(existingOrder.shipping_country_code || 'PK').toUpperCase().slice(0, 2);
    const derivedZip = String(existingOrder.shipping_zip || '44000');

    const cjPayload: Record<string, unknown> = {
      orderNumber: existingOrder.id,
      shippingCountryCode: derivedCountryCode,
      shippingProvince: derivedProvince,
      shippingCity: derivedCity,
      shippingAddress,
      shippingCustomerName: shippingName,
      shippingPhone,
      shippingZip: derivedZip,
      remark: existingOrder.notes || `Skylo Order ${existingOrder.id}`,
      payType: '3',
      products: resolvedItems.map((i) => ({
        vid: i.cj_vid,
        quantity: i.quantity,
      })),
    };
    if (logisticName) cjPayload.logisticName = logisticName;

    // Audit log: started
    await adminClient.from('cj_audit_logs').insert({
      order_id: orderId,
      action: 'submit_order',
      status: 'started',
      actor_user_id: user.id,
      request_payload: cjPayload,
    });

    // 8. Submit to official CJ API v2.0
    const cjData = await cjRequest('POST', '/shopping/order/createOrderV2', { body: cjPayload }) as Record<string, unknown>;
    const cjOrderId = String(cjData?.orderId ?? cjData?.orderNum ?? '').trim();

    if (!cjOrderId) {
      throw new Error('CJ API responded with success, but did not return an orderId.');
    }

    const nowIso = new Date().toISOString();
    await adminClient
      .from('orders')
      .update({
        cj_order_id: cjOrderId,
        cj_submission_status: 'submitted',
        cj_submitted_at: nowIso,
        cj_fulfillment_status: 'processing',
        cj_last_error: null,
        updated_at: nowIso,
      })
      .eq('id', orderId);

    await adminClient.from('cj_audit_logs').insert({
      order_id: orderId,
      action: 'submit_order',
      status: 'success',
      actor_user_id: user.id,
      cj_order_id: cjOrderId,
      response_body: cjData,
    });

    return jsonResponse({
      ok: true,
      orderId,
      cjOrderId,
      submittedAt: nowIso,
      message: `Order successfully submitted to CJdropshipping (${cjOrderId}).`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected CJ submission error.';

    if (claimedOrderId) {
      await adminClient
        .from('orders')
        .update({
          cj_submission_status: 'failed',
          cj_last_error: message,
          updated_at: new Date().toISOString(),
        })
        .eq('id', claimedOrderId);

      await adminClient.from('cj_audit_logs').insert({
        order_id: claimedOrderId,
        action: 'submit_order',
        status: 'failed',
        actor_user_id: user.id,
        error_message: message,
      });
    }

    return jsonResponse({ ok: false, error: message }, 502);
  }
});
