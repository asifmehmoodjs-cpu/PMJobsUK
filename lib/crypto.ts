import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const KEY_BYTES = 32;
const PREFIX = 'v1';

function assertServerSide(): void {
  if (typeof window !== 'undefined') {
    throw new Error('Security violation: lib/crypto.ts cannot be executed in a browser context.');
  }
}

/**
 * Resolves the 32-byte AES-256-GCM key from ENCRYPTION_KEY.
 * Accepts 64-char hex (recommended) or 32-byte base64.
 */
export function resolveEncryptionKey(explicitKey?: string): Buffer {
  assertServerSide();
  const raw = (explicitKey ?? process.env.ENCRYPTION_KEY ?? '').trim();

  if (!raw) {
    throw new Error('ENCRYPTION_KEY environment variable is not configured.');
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }

  const b64 = Buffer.from(raw, 'base64');
  if (b64.length === KEY_BYTES) {
    return b64;
  }

  throw new Error('ENCRYPTION_KEY must be a 64-character hex string or a 32-byte base64 string.');
}

/**
 * Encrypts a secret string using AES-256-GCM with a unique random 96-bit IV.
 * Output format: v1:<iv_base64>:<authTag_base64>:<ciphertext_base64>
 */
export function encryptSecret(plaintext: string, explicitKey?: string): string {
  assertServerSide();
  if (!plaintext) {
    throw new Error('Cannot encrypt an empty secret.');
  }

  const key = resolveEncryptionKey(explicitKey);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    PREFIX,
    iv.toString('base64'),
    authTag.toString('base64'),
    encrypted.toString('base64'),
  ].join(':');
}

/**
 * Decrypts a v1 AES-256-GCM payload back to plaintext on the server.
 */
export function decryptSecret(payload: string, explicitKey?: string): string {
  assertServerSide();
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error('Invalid encrypted secret payload format.');
  }

  const [, ivB64, tagB64, dataB64] = parts;
  const key = resolveEncryptionKey(explicitKey);
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(dataB64, 'base64');

  if (iv.length !== IV_BYTES || authTag.length !== 16) {
    throw new Error('Malformed IV or authentication tag in encrypted payload.');
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Masks any secret for safe display in the Admin UI (e.g. ••••••a91f).
 * Never exposes more than the trailing 4 characters on keys >= 8 chars.
 */
export function maskSecret(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) return '';
  if (trimmed.length < 8) {
    return '••••••';
  }
  return `••••••${trimmed.slice(-4)}`;
}

/**
 * Constant-time bearer secret check for cron endpoints.
 */
export function verifyBearerSecret(authHeader: string | undefined, expectedSecret: string | undefined): boolean {
  assertServerSide();
  if (!authHeader || !expectedSecret) return false;
  const prefix = 'Bearer ';
  if (!authHeader.startsWith(prefix)) return false;
  const provided = Buffer.from(authHeader.slice(prefix.length).trim(), 'utf8');
  const expected = Buffer.from(expectedSecret.trim(), 'utf8');
  if (provided.length !== expected.length || provided.length === 0) return false;
  return crypto.timingSafeEqual(provided, expected);
}
