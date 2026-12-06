import { NextResponse } from 'next/server';
import { requireAdminUser } from '@/lib/api-auth';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { getAdminMetrics } from '@/lib/metrics';
import { logger } from '@/lib/logger';

/**
 * Admin dashboard metrics read endpoint (lean-analytics architecture,
 * 2026-10-21): aggregates live from Upstash Redis counters plus the two
 * Postgres facts that are genuine relational data (assistant-message
 * counts from ai_chat_messages). Authorization mirrors the admin layout
 * gate: a valid session AND an admins-table row with an admin role.
 *
 * Response keeps the same top-level keys the dashboard already consumed
 * from the old RPC (totalUsers/totalMessages/totalViews/totalClicks/
 * topContentTypes/recentActivity) so the UI swap is a data-source change
 * only — "Views" now means file downloads and "Clicks" means AI
 * questions (card labels updated in the dashboard i18n). `dailyCounts`
 * powers honest 7d-vs-prior-7d trend badges without capped-row math.
 */

const TREND_DAYS = 14;

export async function GET() {
  // Security-hardening audit: this route's gate narrowed to admins-rows only
  // while proxy.ts/actions trusted app_metadata OR the table — two different
  // "admin" definitions. It now shares the single policy via
  // `requireAdminUser` (verified session + app_metadata.role OR admins row,
  // failing closed).
  const auth = await requireAdminUser();
  if (!('user' in auth)) return auth.response;

  const snapshot = await getAdminMetrics();

  // ai_chat_messages RLS is owner-only (auth.uid() = user_id), so reading
  // through the cookie client scoped every count to the viewing admin's own
  // chats (audit H24). The caller is already verified as an admin via
  // requireAdminUser above; these two reads are the only service-role uses
  // in the route, and neither returns row payloads to the client.
  const admin = getSupabaseAdmin();

  // Assistant messages are real relational data: all-time total plus a
  // per-day breakdown for the trend windows. Row counts are tiny (the
  // table held 22 assistant rows as of 2026-10-21), so selecting the
  // timestamps and bucketing in-process is cheaper than any RPC.
  const since = new Date(Date.now() - (TREND_DAYS - 1) * 24 * 60 * 60 * 1000);
  since.setUTCHours(0, 0, 0, 0);
  const { data: messageRows, error: messagesError } = await admin
    .from('ai_chat_messages')
    .select('created_at')
    .eq('role', 'assistant')
    .gte('created_at', since.toISOString())
    // The admin client is typed loosely on purpose (see lib/supabase/admin)
    // — its row type infers `never`, so the shape is asserted here.
    .returns<{ created_at: string }[]>();

  if (messagesError) {
    logger.error('[api/admin/metrics] assistant messages query failed', messagesError);
  }

  const perDayMessages = new Map<string, number>();
  let recentMessages = 0;
  for (const row of messageRows ?? []) {
    recentMessages += 1;
    const day = String(row.created_at).slice(0, 10);
    perDayMessages.set(day, (perDayMessages.get(day) ?? 0) + 1);
  }

  // All-time total: cheap exact count on the same indexed table.
  const { count: totalMessages, error: totalError } = await admin
    .from('ai_chat_messages')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'assistant');

  if (totalError) {
    logger.error('[api/admin/metrics] assistant messages count failed', totalError);
  }

  const dailyCounts = snapshot.dailyCounts.map((day) => ({
    ...day,
    assistantMessages: perDayMessages.get(day.date) ?? 0,
  }));

  return NextResponse.json({
    totalUsers: snapshot.activeUsers30d,
    totalMessages: totalMessages ?? recentMessages,
    totalViews: snapshot.totalDownloads,
    totalClicks: snapshot.totalAiQuestions,
    topContentTypes: snapshot.topFiles.map((file) => ({
      type: file.title ?? file.ref,
      count: file.count,
    })),
    recentActivity: snapshot.recentActivity,
    dailyCounts,
    redisConfigured: snapshot.redisConfigured,
  });
}

export const runtime = 'nodejs';
