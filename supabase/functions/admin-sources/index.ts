import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  handleCorsPreflight,
  HttpError,
  jsonResponse,
  requireRole,
} from '../_shared/auth.ts';
import { encryptSecret, maskSecret } from '../_shared/crypto.ts';
import {
  ADAPTERS,
  extractItemsByPath,
  ingestSingleSource,
  loadSourceCredentials,
  parseXmlItems,
  type JobSourceRow,
  type KeywordRuleRow,
} from '../_shared/job-ingestion.ts';

const ActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('list') }),
  z.object({
    action: z.literal('update_source'),
    sourceId: z.string().uuid(),
    is_enabled: z.boolean().optional(),
    schedule: z.enum(['hourly', '3-hourly', 'daily', 'manual']).optional(),
    search_terms: z.array(z.string().min(1).max(80)).max(20).optional(),
    locations: z.array(z.string().min(1).max(80)).max(20).optional(),
    max_pages_per_run: z.number().int().min(1).max(20).optional(),
    rate_limit_rpm: z.number().int().min(1).max(300).optional(),
    config: z.record(z.unknown()).optional(),
    field_mapping: z.record(z.string()).optional(),
    attribution_url: z.string().max(400).optional(),
  }),
  z.object({
    action: z.literal('save_and_test'),
    sourceId: z.string().uuid(),
    credentials: z.record(z.string()).optional().default({}),
    config: z.record(z.unknown()).optional(),
    field_mapping: z.record(z.string()).optional(),
    is_enabled: z.boolean().optional(),
    schedule: z.enum(['hourly', '3-hourly', 'daily', 'manual']).optional(),
    search_terms: z.array(z.string().min(1).max(80)).max(20).optional(),
    locations: z.array(z.string().min(1).max(80)).max(20).optional(),
    max_pages_per_run: z.number().int().min(1).max(20).optional(),
  }),
  z.object({
    action: z.literal('run_now'),
    sourceId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('test_preview'),
    sourceId: z.string().uuid(),
    endpointUrl: z.string().url().max(600),
    adapterType: z.enum(['generic_json', 'generic_xml', 'generic_rss', 'joblookup']),
    itemsPath: z.string().max(120).optional().default(''),
    itemTag: z.string().max(60).optional().default(''),
    apiKey: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal('logs'),
    sourceId: z.string().uuid(),
  }),
]);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const { originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) return jsonResponse(req, { error: 'Origin not allowed.' }, 403);
  if (req.method !== 'POST') return jsonResponse(req, { error: 'Method not allowed.' }, 405);

  try {
    const { profile: actor, supabaseAdmin } = await requireRole(req, [
      'support',
      'admin',
      'super_admin',
    ]);

    const rawBody = await req.json().catch(() => null);
    const parsed = ActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(
        req,
        { error: 'Invalid request body.', details: parsed.error.flatten().fieldErrors },
        400
      );
    }

    const input = parsed.data;

    if (input.action === 'list') {
      const [{ data: sources, error: srcErr }, { data: creds }] = await Promise.all([
        supabaseAdmin.from('job_sources').select('*').order('name', { ascending: true }),
        supabaseAdmin.from('api_credentials').select('source_id, key_name, masked_preview, updated_at'),
      ]);
      if (srcErr) return jsonResponse(req, { error: 'Failed to load job sources.' }, 500);

      const enriched = (sources || []).map((s) => ({
        ...s,
        requiredCredentials: ADAPTERS[s.adapter_type]?.getRequiredCredentials() ?? [],
        credentialsPreview: (creds || []).filter((c) => c.source_id === s.id),
      }));
      return jsonResponse(req, { sources: enriched });
    }

    if (input.action === 'logs') {
      const [{ data: runs }, { data: logs }] = await Promise.all([
        supabaseAdmin
          .from('fetch_runs')
          .select('*')
          .eq('source_id', input.sourceId)
          .order('started_at', { ascending: false })
          .limit(15),
        supabaseAdmin
          .from('fetch_logs')
          .select('*')
          .eq('source_id', input.sourceId)
          .order('created_at', { ascending: false })
          .limit(40),
      ]);
      return jsonResponse(req, { runs: runs || [], logs: logs || [] });
    }

    // All mutating/testing/running actions require admin or super_admin
    if (actor.role !== 'admin' && actor.role !== 'super_admin') {
      throw new HttpError(403, 'Only admin or super_admin can modify or run job sources.');
    }

    const { data: source, error: lookupErr } = await supabaseAdmin
      .from('job_sources')
      .select('*')
      .eq('id', input.sourceId)
      .single();

    if (lookupErr || !source) {
      return jsonResponse(req, { error: 'Job source not found.' }, 404);
    }

    if (input.action === 'update_source') {
      const patch: Record<string, unknown> = {};
      if (input.is_enabled !== undefined) {
        patch.is_enabled = input.is_enabled;
        if (!input.is_enabled) patch.status = 'disabled';
      }
      if (input.schedule !== undefined) patch.schedule = input.schedule;
      if (input.search_terms !== undefined) patch.search_terms = input.search_terms;
      if (input.locations !== undefined) patch.locations = input.locations;
      if (input.max_pages_per_run !== undefined) patch.max_pages_per_run = input.max_pages_per_run;
      if (input.rate_limit_rpm !== undefined) patch.rate_limit_rpm = input.rate_limit_rpm;
      if (input.config !== undefined) patch.config = input.config;
      if (input.field_mapping !== undefined) patch.field_mapping = input.field_mapping;
      if (input.attribution_url !== undefined) patch.attribution_url = input.attribution_url;

      const { data: updated, error: upErr } = await supabaseAdmin
        .from('job_sources')
        .update(patch)
        .eq('id', source.id)
        .select('*')
        .single();
      if (upErr) return jsonResponse(req, { error: upErr.message }, 500);

      await supabaseAdmin.from('admin_logs').insert({
        actor_id: actor.id,
        actor_email: actor.email,
        actor_role: actor.role,
        action: 'source.update',
        entity_type: 'job_source',
        entity_id: source.id,
        summary: `Updated job source ${source.name}`,
        metadata: { fields: Object.keys(patch) },
      });

      return jsonResponse(req, { source: updated });
    }

    if (input.action === 'save_and_test') {
      // Save any non-empty encrypted credentials
      for (const [keyName, plain] of Object.entries(input.credentials)) {
        const val = plain.trim();
        if (!val) continue;
        const encrypted = await encryptSecret(val);
        await supabaseAdmin.from('api_credentials').upsert(
          {
            source_id: source.id,
            key_name: keyName,
            encrypted_value: encrypted,
            masked_preview: maskSecret(val),
            updated_by: actor.id,
          },
          { onConflict: 'source_id,key_name' }
        );
      }

      const patch: Record<string, unknown> = {};
      if (input.config !== undefined) patch.config = input.config;
      if (input.field_mapping !== undefined) patch.field_mapping = input.field_mapping;
      if (input.is_enabled !== undefined) patch.is_enabled = input.is_enabled;
      if (input.schedule !== undefined) patch.schedule = input.schedule;
      if (input.search_terms !== undefined) patch.search_terms = input.search_terms;
      if (input.locations !== undefined) patch.locations = input.locations;
      if (input.max_pages_per_run !== undefined) patch.max_pages_per_run = input.max_pages_per_run;

      let workingSource = source as JobSourceRow;
      if (Object.keys(patch).length > 0) {
        const { data: updatedSrc } = await supabaseAdmin
          .from('job_sources')
          .update(patch)
          .eq('id', source.id)
          .select('*')
          .single();
        if (updatedSrc) workingSource = updatedSrc as JobSourceRow;
      }

      const adapter = ADAPTERS[workingSource.adapter_type];
      if (!adapter) {
        return jsonResponse(req, { ok: false, message: 'Manual sources do not test remote APIs.' });
      }

      const creds = await loadSourceCredentials(supabaseAdmin, source.id);
      const testRes = await adapter.testConnection(creds, workingSource);

      await supabaseAdmin
        .from('job_sources')
        .update({
          status: testRes.ok ? 'connected' : 'error',
          last_error: testRes.ok ? null : testRes.message,
        })
        .eq('id', source.id);

      await supabaseAdmin.from('admin_logs').insert({
        actor_id: actor.id,
        actor_email: actor.email,
        actor_role: actor.role,
        action: 'source.save_and_test',
        entity_type: 'job_source',
        entity_id: source.id,
        summary: `Saved & tested ${source.name}: ${testRes.ok ? 'connected' : 'error'}`,
        metadata: { ok: testRes.ok, httpStatus: testRes.httpStatus },
      });

      return jsonResponse(req, testRes);
    }

    if (input.action === 'test_preview') {
      const parsedUrl = new URL(input.endpointUrl);
      if (parsedUrl.protocol !== 'https:') {
        return jsonResponse(req, { error: 'Custom feed endpoint must use https://' }, 400);
      }

      const creds = await loadSourceCredentials(supabaseAdmin, source.id);
      const bearer = input.apiKey?.trim() || creds.api_key;
      const headers: Record<string, string> = {};
      if (bearer) headers.Authorization = `Bearer ${bearer}`;

      const res = await fetch(input.endpointUrl, { headers });
      if (!res.ok) {
        return jsonResponse(req, { error: `Preview fetch returned HTTP ${res.status}` }, 400);
      }

      const rawText = await res.text();
      const rawItems =
        input.adapterType === 'generic_xml' || input.adapterType === 'generic_rss'
          ? parseXmlItems(rawText, input.itemTag)
          : extractItemsByPath(JSON.parse(rawText), input.itemsPath);

      const sampleItems = rawItems.slice(0, 5);
      const detectedKeys = Array.from(
        new Set(
          sampleItems.flatMap((it) =>
            it && typeof it === 'object' ? Object.keys(it as Record<string, unknown>) : []
          )
        )
      );

      return jsonResponse(req, {
        totalFound: rawItems.length,
        detectedKeys,
        sampleItems,
      });
    }

    if (input.action === 'run_now') {
      const { data: rules } = await supabaseAdmin
        .from('keyword_rules')
        .select('rule_type, pattern, is_regex, is_active')
        .eq('is_active', true);

      const summary = await ingestSingleSource(
        supabaseAdmin,
        source as JobSourceRow,
        (rules as KeywordRuleRow[]) || []
      );

      await supabaseAdmin.from('admin_logs').insert({
        actor_id: actor.id,
        actor_email: actor.email,
        actor_role: actor.role,
        action: 'source.run_now',
        entity_type: 'job_source',
        entity_id: source.id,
        summary: `Manual ingestion run for ${source.name}: ${summary.inserted} new jobs`,
        metadata: summary,
      });

      return jsonResponse(req, summary);
    }

    return jsonResponse(req, { error: 'Unsupported action.' }, 400);
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(req, { error: err.message }, err.status);
    }
    return jsonResponse(req, { error: 'Unexpected error managing job sources.' }, 500);
  }
});
