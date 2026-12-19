/**
 * Browser-local PBKDF2-SHA256 fallback used STRICTLY when no /api auth server is deployed
 * (for example when hosted statically on GitHub Pages).
 * Zero plaintext passwords and zero hardcoded credentials.
 * Note: Client-side verification cannot replace server-side auth on Cloud Run / Node.
 */

export type LocalProtectedRole = 'me' | 'direction';

interface LocalHashRecord {
  algorithm: 'PBKDF2-SHA256';
  iterations: number;
  saltHex: string;
  hashHex: string;
  updatedAt: string;
}

type LocalHashStore = Partial<Record<LocalProtectedRole, LocalHashRecord>>;

const LOCAL_AUTH_STORE_KEY = 'meal_local_role_hashes_v1';
const PBKDF2_ITERATIONS = 100_000;
const DERIVED_KEY_BITS = 256;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
export const LOCAL_MIN_PASSWORD_LENGTH = 8;

const MAX_ATTEMPTS = 5;
const COOLDOWN_MS = 30_000;
let failedAttempts = 0;
let blockedUntil = 0;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function readStore(): LocalHashStore {
  try {
    const raw = localStorage.getItem(LOCAL_AUTH_STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as LocalHashStore;
  } catch {
    return {};
  }
}

function writeStore(store: LocalHashStore): void {
  localStorage.setItem(LOCAL_AUTH_STORE_KEY, JSON.stringify(store));
}

async function deriveKeyBytes(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Web Crypto API indisponible dans ce navigateur.');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBuffer = new Uint8Array(salt).buffer;
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    DERIVED_KEY_BITS
  );
  return new Uint8Array(bits);
}

export function getLocalAuthStatus(): {
  roles: {
    me: { configured: boolean; source: 'setup' | 'unset' };
    direction: { configured: boolean; source: 'setup' | 'unset' };
  };
  minPasswordLength: number;
} {
  const store = readStore();
  return {
    roles: {
      me: store.me ? { configured: true, source: 'setup' } : { configured: false, source: 'unset' },
      direction: store.direction
        ? { configured: true, source: 'setup' }
        : { configured: false, source: 'unset' },
    },
    minPasswordLength: LOCAL_MIN_PASSWORD_LENGTH,
  };
}

export async function setupLocalRolePassword(
  role: LocalProtectedRole,
  password: string,
  confirmPassword: string
): Promise<{ ok: true; expiresAt: number } | { ok: false; error: string }> {
  const store = readStore();
  if (store[role]) {
    return {
      ok: false,
      error: 'Un mot de passe local est déjà défini pour ce profil sur ce navigateur.',
    };
  }
  if (password.length < LOCAL_MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Le mot de passe doit contenir au moins ${LOCAL_MIN_PASSWORD_LENGTH} caractères.`,
    };
  }
  if (password !== confirmPassword) {
    return {
      ok: false,
      error: 'Les deux mots de passe ne correspondent pas.',
    };
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hashBytes = await deriveKeyBytes(password, salt, PBKDF2_ITERATIONS);
  store[role] = {
    algorithm: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    saltHex: bytesToHex(salt),
    hashHex: bytesToHex(hashBytes),
    updatedAt: new Date().toISOString(),
  };
  writeStore(store);

  return { ok: true, expiresAt: Date.now() + SESSION_TTL_MS };
}

export async function loginLocalRolePassword(
  role: LocalProtectedRole,
  password: string
): Promise<{ ok: true; expiresAt: number } | { ok: false; error: string; needsSetup?: boolean }> {
  const now = Date.now();
  if (now < blockedUntil) {
    const secs = Math.ceil((blockedUntil - now) / 1000);
    return {
      ok: false,
      error: `Trop de tentatives. Réessayez dans ${secs} s.`,
    };
  }

  const store = readStore();
  const record = store[role];
  if (!record) {
    return {
      ok: false,
      error: 'Aucun mot de passe local défini pour ce profil. Effectuez la configuration initiale.',
      needsSetup: true,
    };
  }

  const salt = hexToBytes(record.saltHex);
  const expected = hexToBytes(record.hashHex);
  const candidate = await deriveKeyBytes(password, salt, record.iterations || PBKDF2_ITERATIONS);

  if (!constantTimeEqual(candidate, expected)) {
    failedAttempts += 1;
    if (failedAttempts >= MAX_ATTEMPTS) {
      blockedUntil = Date.now() + COOLDOWN_MS;
      failedAttempts = 0;
    }
    return {
      ok: false,
      error: 'Mot de passe incorrect pour ce profil.',
    };
  }

  failedAttempts = 0;
  blockedUntil = 0;
  return { ok: true, expiresAt: Date.now() + SESSION_TTL_MS };
}
