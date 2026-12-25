/**
 * Skylo — Supabase Edge Function: `cj-sync-tracking`
 *
 * Synchronizes CJdropshipping order status & logistics tracking into Supabase.
 * Official CJ API v2.0 endpoints:
 *   - GET /api2.0/v1/shopping/order/getOrderDetail?orderId=...
 *   - GET /api2.0/v1/logistic/trackInfo?trackNumber=...
 *
 * Authorization:
 *   - Accepts EITHER an authorized Skylo Admin JWT (manual sync from dashboard)
 *   - OR matching `x-cron-secret` header matching `CRON_SECRET` secret (scheduled Cron)
 *
 * Safety:
 *   - Never overwrites existing valid tracking number / carrier / events with empty values.
 *   - Handles rate limits & per-order errors gracefully without crashing the whole batch.
 *   - Logs errors & successes in `public.cj_audit_logs`.
 */

import {
  cjRequest,
  corsHeaders,
  createServiceClient,
  isValidUuid,
  jsonResponse,
  requireAdminUser,
} from '../_shared/cj.ts';

function mapCjFulfillmentStatus(rawStatus: string, hasTracking: boolean): string {
  const s = String(rawStatus || '').toUpperCase();
  if (s.includes('CANCEL') || s.includes('CLOSED')) return 'cancelled';
  if (s.includes('DELIVERED') || s.includes('COMPLETE') || s.includes('SIGNED')) return 'delivered';
  if (s.includes('EXCEPTION') || s.includes('ALERT') || s.includes('RETURN') || s.includes('FAIL')) return 'exception';
  if (s.includes('DISPATCH') || s.includes('SHIPPED') || s.includes('TRANSIT') || hasTracking) return 'shipped';
  if (s.includes('UNPAID') || s.includes('CREATED') || s.includes('WAIT')) return 'pending';
  return 'processing';
}

function mapSkyloOrderStatus(fulfillment: string, currentStatus: string): string {
  if (currentStatus === 'cancelled') return 'cancelled';
  if (fulfillment === 'delivered') return 'delivered';
  if (fulfillment === 'shipped') return 'shipped';
  if (fulfillment === 'processing' && currentStatus === 'pending') return 'confirmed';
  return currentStatus;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed. Use POST.' }, 405);
  }

  // Authorize via CRON_SECRET OR Admin JWT
  const cronSecret = Deno.env.get('CRON_SECRET');
  const providedCron = req.headers.get('x-cron-secret') || '';
  const isCron = Boolean(cronSecret && providedCron && providedCron === cronSecret);

  let adminClient;
  let actorUserId: string | null = null;

  if (isCron) {
    adminClient = createServiceClient();
  } else {
    const auth = await requireAdminUser(req);
    if (!auth.ok) {
      return jsonResponse({ error: auth.error }, auth.status);
    }
    adminClient = auth.adminClient;
    actorUserId = auth.user.id;
  }

  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const singleOrderId = body.orderId ? String(body.orderId).trim() : '';

    if (singleOrderId && !isValidUuid(singleOrderId)) {
      return jsonResponse({ error: 'Invalid orderId UUID.' }, 400);
    }

    let query = adminClient
      .from('orders')
      .select('id, status, cj_order_id, cj_tracking_number, cj_shipping_carrier, cj_fulfillment_status, cj_tracking_events')
      .not('cj_order_id', 'is', null)
      .eq('cj_submission_status', 'submitted');

    if (singleOrderId) {
      query = query.eq('id', singleOrderId);
    } else {
      query = query
        .or('cj_fulfillment_status.is.null,cj_fulfillment_status.not.in.(delivered,cancelled)')
        .order('cj_last_sync_at', { ascending: true, nullsFirst: true })
        .limit(25);
    }

    const { data: orders, error: fetchErr } = await query;
    if (fetchErr) {
      console.error('[cj-sync-tracking] Failed to load submitted orders:', fetchErr);
      throw new Error(`Failed to load submitted orders: ${fetchErr.message}`);
    }

    if (!orders || orders.length === 0) {
      console.log('[cj-sync-tracking] No eligible CJ orders found.');
      return jsonResponse({
        ok: true,
        updated: 0,
        errors: 0,
        message: 'No eligible CJ orders found',
        results: [],
      });
    }

    const results: Array<{ orderId: string; ok: boolean; status?: string; trackingNumber?: string | null; error?: string }> = [];

    for (let i = 0; i < orders.length; i++) {
      const order = orders[i];
      if (i > 0) await sleep(300); // Respect CJ API rate limits

      try {
        const detail = await cjRequest('GET', '/shopping/order/getOrderDetail', {
          params: { orderId: String(order.cj_order_id) },
        }) as Record<string, unknown>;

        const rawCjStatus = String(detail?.orderStatus ?? '');
        const newTrackNum = String(detail?.trackNumber ?? detail?.trackingNumber ?? '').trim();
        const newCarrier = String(detail?.logisticName ?? '').trim();

        const effectiveTrackNum = newTrackNum || String(order.cj_tracking_number || '').trim() || null;
        const effectiveCarrier = newCarrier || String(order.cj_shipping_carrier || '').trim() || null;

        let newEvents: unknown[] = [];
        let trackStatusStr = '';

        if (effectiveTrackNum) {
          try {
            const trackData = await cjRequest('GET', '/logistic/trackInfo', {
              params: { trackNumber: effectiveTrackNum },
            });
            const trackObj = Array.isArray(trackData) ? trackData[0] : trackData;
            if (trackObj && typeof trackObj === 'object') {
              const tRec = trackObj as Record<string, unknown>;
              trackStatusStr = String(tRec.trackingStatus ?? '');
              if (Array.isArray(tRec.trackingDetails) && tRec.trackingDetails.length > 0) {
                newEvents = tRec.trackingDetails;
              } else if (Array.isArray(tRec.routes) && tRec.routes.length > 0) {
                newEvents = tRec.routes;
              }
            }
          } catch (trackErr) {
            // Do not fail entire sync if carrier tracking isn't active yet
            const tMsg = trackErr instanceof Error ? trackErr.message : String(trackErr);
            console.warn(`[cj-sync-tracking] Tracking info pending for order ${order.id} (CJ ${order.cj_order_id}): ${tMsg}`);
            await adminClient.from('cj_audit_logs').insert({
              order_id: order.id,
              action: 'sync_tracking',
              status: 'skipped',
              actor_user_id: actorUserId,
              cj_order_id: String(order.cj_order_id),
              error_message: `Tracking info pending: ${tMsg}`,
            });
          }
        }

        const existingEvents = Array.isArray(order.cj_tracking_events) ? order.cj_tracking_events : [];
        const effectiveEvents = newEvents.length > 0 ? newEvents : existingEvents;

        const fulfillment = mapCjFulfillmentStatus(trackStatusStr || rawCjStatus, Boolean(effectiveTrackNum));
        const nextOrderStatus = mapSkyloOrderStatus(fulfillment, String(order.status || 'pending'));
        const nowIso = new Date().toISOString();

        const { error: updErr } = await adminClient
          .from('orders')
          .update({
            cj_fulfillment_status: fulfillment,
            cj_tracking_number: effectiveTrackNum,
            cj_shipping_carrier: effectiveCarrier,
            cj_tracking_events: effectiveEvents,
            cj_last_sync_at: nowIso,
            status: nextOrderStatus,
            updated_at: nowIso,
          })
          .eq('id', order.id);

        if (updErr) {
          console.error(`[cj-sync-tracking] DB update failed for order ${order.id}:`, updErr);
          throw new Error(`Database update failed: ${updErr.message}`);
        }

        await adminClient.from('cj_audit_logs').insert({
          order_id: order.id,
          action: 'sync_tracking',
          status: 'success',
          actor_user_id: actorUserId,
          cj_order_id: String(order.cj_order_id),
          response_body: { fulfillment, trackingNumber: effectiveTrackNum, carrier: effectiveCarrier },
        });

        results.push({
          orderId: order.id,
          ok: true,
          status: fulfillment,
          trackingNumber: effectiveTrackNum,
        });
      } catch (orderErr) {
        const msg = orderErr instanceof Error ? orderErr.message : String(orderErr);
        console.error(`[cj-sync-tracking] Error syncing order ${order.id} (CJ ${order.cj_order_id}):`, msg);
        await adminClient.from('cj_audit_logs').insert({
          order_id: order.id,
          action: 'sync_tracking',
          status: 'failed',
          actor_user_id: actorUserId,
          cj_order_id: String(order.cj_order_id),
          error_message: msg,
        });
        results.push({ orderId: order.id, ok: false, error: msg });
      }
    }

    const updatedCount = results.filter((r) => r.ok).length;
    const errorCount = results.filter((r) => !r.ok).length;

    console.log(`[cj-sync-tracking] Sync complete: ${updatedCount} updated, ${errorCount} error(s).`);

    return jsonResponse({
      ok: true,
      updated: updatedCount,
      errors: errorCount,
      message: errorCount > 0
        ? `Tracking synchronization completed with ${errorCount} error(s)`
        : 'Tracking synchronization completed',
      results,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected tracking sync error.';
    console.error('[cj-sync-tracking] Fatal error:', message);
    return jsonResponse({ ok: false, updated: 0, errors: 1, error: message, message }, 500);
  }
});
