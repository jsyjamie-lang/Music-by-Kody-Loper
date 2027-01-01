import crypto from 'node:crypto';

export interface EncryptedPayload {
  algorithm: 'aes-256-gcm';
  ciphertext: string;
  iv: string;
  authTag: string;
}

const KEY_BYTES = 32;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

export function isEncryptionKeyConfigured(): boolean {
  try {
    readEncryptionKey();
    return true;
  } catch {
    return false;
  }
}

export function readEncryptionKey(): Buffer {
  const raw = process.env.TOKEN_ENCRYPTION_KEY?.trim() || '';
  if (!raw) {
    throw new Error(
      'Server environment variable TOKEN_ENCRYPTION_KEY is not configured. Provide a 32-byte key encoded as 64 hex characters or base64.',
    );
  }

  // 64 hex chars => 32 raw bytes
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }

  // Base64 => verify exact 32-byte decoded length
  const decoded = Buffer.from(raw, 'base64');
  if (decoded.length === KEY_BYTES && /^[A-Za-z0-9+/=_-]+$/.test(raw)) {
    return decoded;
  }

  throw new Error(
    'TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes (64 hex characters or 44-character base64).',
  );
}

export function encryptJson(value: unknown): EncryptedPayload {
  const key = readEncryptionKey();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });

  const plaintext = Buffer.from(JSON.stringify(value), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    algorithm: 'aes-256-gcm',
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

export function decryptJson<T>(payload: EncryptedPayload): T {
  if (payload.algorithm !== 'aes-256-gcm') {
    throw new Error('Unsupported token encryption algorithm.');
  }

  const key = readEncryptionKey();
  const iv = Buffer.from(payload.iv, 'base64');
  const authTag = Buffer.from(payload.authTag, 'base64');
  const ciphertext = Buffer.from(payload.ciphertext, 'base64');

  if (iv.length !== IV_BYTES) {
    throw new Error('Invalid encryption IV length.');
  }
  if (authTag.length !== AUTH_TAG_BYTES) {
    throw new Error('Invalid encryption authentication tag length.');
  }

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8')) as T;
}
