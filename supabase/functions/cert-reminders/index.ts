import {
  buildCorsHeaders,
  getServiceSupabase,
  handleCorsPreflight,
  jsonResponse,
} from '../_shared/auth.ts';
import { verifyCronSecret } from '../_shared/crypto.ts';
import { sendTemplatedEmail } from '../_shared/email.ts';

interface UserCertRow {
  id: string;
  user_id: string;
  custom_name: string | null;
  expires_at: string | null;
  reminder_days_before: number;
  reminder_sent_at: string | null;
  status: 'active' | 'expiring_soon' | 'expired' | 'planned';
  profiles?: { email: string; full_name: string; is_suspended: boolean } | null;
  certifications?: { name: string } | null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const { originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) return jsonResponse(req, { error: 'Origin not allowed.' }, 403);
  if (req.method !== 'POST') return jsonResponse(req, { error: 'Method not allowed.' }, 405);

  if (!verifyCronSecret(req)) {
    return jsonResponse(req, { error: 'Unauthorized: invalid CRON_SECRET.' }, 401);
  }

  try {
    const supabaseAdmin = getServiceSupabase();
    const { data, error } = await supabaseAdmin
      .from('user_certifications')
      .select('id, user_id, custom_name, expires_at, reminder_days_before, reminder_sent_at, status, profiles(email, full_name, is_suspended), certifications(name)')
      .not('expires_at', 'is', null)
      .in('status', ['active', 'expiring_soon'])
      .limit(500);

    if (error) {
      return jsonResponse(req, { error: 'Failed to load user certifications.' }, 500);
    }

    const nowMs = Date.now();
    let remindersSent = 0;
    let statusesUpdated = 0;

    for (const row of ((data as unknown as UserCertRow[]) || [])) {
      if (!row.expires_at) continue;
      const expiryMs = new Date(`${row.expires_at}T23:59:59Z`).getTime();
      const daysLeft = Math.ceil((expiryMs - nowMs) / 86400_000);

      if (daysLeft < 0 && row.status !== 'expired') {
        await supabaseAdmin
          .from('user_certifications')
          .update({ status: 'expired' })
          .eq('id', row.id);
        statusesUpdated++;
        continue;
      }

      if (daysLeft >= 0 && daysLeft <= (row.reminder_days_before || 60)) {
        if (row.status === 'active') {
          await supabaseAdmin
            .from('user_certifications')
            .update({ status: 'expiring_soon' })
            .eq('id', row.id);
          statusesUpdated++;
        }

        if (!row.reminder_sent_at && row.profiles?.email && !row.profiles.is_suspended) {
          const certName = row.certifications?.name || row.custom_name || 'PM Certification';
          const result = await sendTemplatedEmail(supabaseAdmin, {
            to: row.profiles.email,
            templateKey: 'cert_reminder',
            variables: {
              candidate_name: row.profiles.full_name || 'there',
              certification_name: certName,
              expires_at: row.expires_at,
              days_left: String(daysLeft),
            },
          });

          if (result.sent) {
            await supabaseAdmin
              .from('user_certifications')
              .update({ reminder_sent_at: new Date().toISOString() })
              .eq('id', row.id);
            remindersSent++;
          }
        }
      }
    }

    return jsonResponse(req, {
      ok: true,
      checked: (data ?? []).length,
      statusesUpdated,
      remindersSent,
    });
  } catch (err) {
    return jsonResponse(
      req,
      { error: err instanceof Error ? err.message : 'Certification reminder run failed.' },
      500
    );
  }
});
