import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const PREFIX = 'v1';
const IV_BYTES = 12;

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function importAesKey(): Promise<CryptoKey> {
  const raw = (Deno.env.get('ENCRYPTION_KEY') ?? '').trim();
  if (!raw) {
    throw new Error('ENCRYPTION_KEY secret is not configured in Edge Functions.');
  }

  let keyBytes: Uint8Array;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    keyBytes = hexToBytes(raw);
  } else {
    keyBytes = base64ToBytes(raw);
    if (keyBytes.length !== 32) {
      throw new Error('ENCRYPTION_KEY must be a 64-char hex string or 32-byte base64 key.');
    }
  }

  return await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptSecret(plaintext: string): Promise<string> {
  if (!plaintext) throw new Error('Cannot encrypt an empty secret.');
  const key = await importAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const encoded = new TextEncoder().encode(plaintext);
  const encryptedBuf = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, encoded)
  );
  const ciphertext = encryptedBuf.slice(0, encryptedBuf.length - 16);
  const authTag = encryptedBuf.slice(encryptedBuf.length - 16);

  return [
    PREFIX,
    bytesToBase64(iv),
    bytesToBase64(authTag),
    bytesToBase64(ciphertext),
  ].join(':');
}

export async function decryptSecret(payload: string): Promise<string> {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error('Invalid encrypted secret payload format.');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const iv = base64ToBytes(ivB64);
  const tag = base64ToBytes(tagB64);
  const ciphertext = base64ToBytes(dataB64);
  if (iv.length !== IV_BYTES || tag.length !== 16) {
    throw new Error('Malformed encrypted secret payload.');
  }

  const combined = new Uint8Array(ciphertext.length + tag.length);
  combined.set(ciphertext, 0);
  combined.set(tag, ciphertext.length);

  const key = await importAesKey();
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, combined);
  return new TextDecoder().decode(decrypted);
}

export function maskSecret(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) return '';
  if (trimmed.length < 8) return '••••••';
  return `••••••${trimmed.slice(-4)}`;
}

export function verifyCronSecret(req: Request): boolean {
  const expected = (Deno.env.get('CRON_SECRET') ?? '').trim();
  const authHeader = req.headers.get('authorization') ?? '';
  if (!expected || !authHeader.startsWith('Bearer ')) return false;
  const provided = authHeader.slice('Bearer '.length).trim();

  const a = new TextEncoder().encode(provided);
  const b = new TextEncoder().encode(expected);
  if (a.length !== b.length || a.length === 0) return false;

  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function checkRateLimit(
  supabaseAdmin: SupabaseClient,
  key: string,
  windowSeconds: number,
  maxRequests: number
): Promise<{ allowed: boolean; count: number }> {
  const nowMs = Date.now();
  const bucketMs = Math.floor(nowMs / (windowSeconds * 1000)) * (windowSeconds * 1000);
  const windowStart = new Date(bucketMs).toISOString();

  const { data: existing } = await supabaseAdmin
    .from('rate_limits')
    .select('count')
    .eq('key', key)
    .eq('window_start', windowStart)
    .maybeSingle();

  const nextCount = (existing?.count ?? 0) + 1;
  if (nextCount > maxRequests) {
    return { allowed: false, count: existing?.count ?? maxRequests };
  }

  await supabaseAdmin.from('rate_limits').upsert(
    {
      key,
      window_start: windowStart,
      count: nextCount,
    },
    { onConflict: 'key,window_start' }
  );

  return { allowed: true, count: nextCount };
}
