/** PBKDF2-SHA256 password hashes compatible with Workers Web Crypto (replaces bcrypt from the Node build). Format: pbkdf2-sha256$iter$saltB64$keyB64 */
const PREFIX = "pbkdf2-sha256";
const DEFAULT_ITERATIONS = 210_000;
const SALT_BYTES = 16;
const KEY_BYTES = 32;

function encodeB64(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

function decodeB64(s: string): Uint8Array {
  const binary = atob(s);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function deriveKey(
  password: string,
  salt: Uint8Array,
  iterations: number,
  keyLen: number,
): Promise<Uint8Array> {
  const enc = new TextEncoder().encode(password);
  const baseKey = await crypto.subtle.importKey("raw", enc, "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    baseKey,
    keyLen * 8,
  );
  return new Uint8Array(bits);
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const key = await deriveKey(password, salt, DEFAULT_ITERATIONS, KEY_BYTES);
  return `${PREFIX}$${DEFAULT_ITERATIONS}$${encodeB64(salt)}$${encodeB64(key)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!stored.startsWith(`${PREFIX}$`)) return false;
  const parts = stored.split("$");
  if (parts.length !== 4) return false;
  const [, iterRaw, saltB64, keyB64] = parts;
  const iterations = Number(iterRaw);
  if (!Number.isFinite(iterations) || iterations < 50_000) return false;

  let salt: Uint8Array;
  let expected: Uint8Array;
  try {
    salt = decodeB64(saltB64 ?? "");
    expected = decodeB64(keyB64 ?? "");
  } catch {
    return false;
  }

  const key = await deriveKey(password, salt, iterations, expected.byteLength);
  return timingSafeEqual(key, expected);
}
