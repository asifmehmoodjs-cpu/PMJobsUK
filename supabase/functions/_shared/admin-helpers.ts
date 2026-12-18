import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import type { AuthProfile } from './auth.ts';
import { encryptSecret, maskSecret, sha256Hex } from './crypto.ts';

export async function writeAdminLog(
  supabaseAdmin: SupabaseClient,
  actor: AuthProfile,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  metadata: Record<string, unknown> = {}
) {
  await supabaseAdmin.from('admin_logs').insert({
    actor_id: actor.id,
    actor_email: actor.email,
    actor_role: actor.role,
    action,
    entity_type: entityType,
    entity_id: entityId,
    summary: summary.slice(0, 500),
    metadata,
  });
}

export async function upsertSetting(
  supabaseAdmin: SupabaseClient,
  options: {
    key: string;
    value: unknown;
    isSecret?: boolean;
    secretPlaintext?: string;
    description?: string;
    updatedBy: string;
  }
) {
  if (options.isSecret) {
    if (!options.secretPlaintext) return;
    const encrypted_value = await encryptSecret(options.secretPlaintext);
    const masked_preview = maskSecret(options.secretPlaintext);
    const { error } = await supabaseAdmin.from('settings').upsert(
      {
        key: options.key,
        value: null,
        is_secret: true,
        encrypted_value,
        masked_preview,
        description: options.description ?? '',
        updated_by: options.updatedBy,
      },
      { onConflict: 'key' }
    );
    if (error) throw new Error(`Failed to store secret setting ${options.key}`);
    return;
  }

  const { error } = await supabaseAdmin.from('settings').upsert(
    {
      key: options.key,
      value: options.value,
      is_secret: false,
      encrypted_value: null,
      masked_preview: '',
      description: options.description ?? '',
      updated_by: options.updatedBy,
    },
    { onConflict: 'key' }
  );
  if (error) throw new Error(`Failed to store setting ${options.key}`);
}

export interface SettingRow {
  key: string;
  value: unknown;
  is_secret: boolean;
  encrypted_value: string | null;
  masked_preview: string | null;
}

export async function getSettingsMap(
  supabaseAdmin: SupabaseClient,
  keys: string[]
): Promise<Map<string, SettingRow>> {
  const { data } = await supabaseAdmin
    .from('settings')
    .select('key, value, is_secret, encrypted_value, masked_preview')
    .in('key', keys);

  return new Map<string, SettingRow>((data ?? []).map((row) => [row.key, row as SettingRow]));
}

export function makeJobSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const rand = crypto.randomUUID().slice(0, 6);
  return `${base || 'pm-role'}-${rand}`;
}

export function makeEmployerSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const rand = crypto.randomUUID().slice(0, 5);
  return `${base || 'employer'}-${rand}`;
}

export async function computeJobDedupeHash(title: string, company: string, location: string): Promise<string> {
  const norm = `${title.trim().toLowerCase()}|${company.trim().toLowerCase()}|${location.trim().toLowerCase()}`;
  return await sha256Hex(norm);
}

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function parseCsvStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (typeof val === 'string') {
    return val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}
