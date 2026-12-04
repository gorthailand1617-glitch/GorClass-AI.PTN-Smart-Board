import type { StageState } from '../types';

export interface BroadcastSigner {
  publicJwk: Record<string, unknown>;
  sign: (data: unknown) => Promise<{ raw: string; sig: string } | null>;
}

const VALID_STAGE_KINDS = new Set([
  'welcome',
  'timer',
  'picker',
  'sound',
  'prompt',
  'media',
  'whiteboard',
  'canvas',
]);

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Generates an in-memory ECDSA P-256 keypair for signing live Stage Broadcast frames.
 * Only the public JWK is persisted to `sessions.stage` (protected by Postgres Teacher RLS).
 */
export async function createBroadcastSigner(): Promise<BroadcastSigner | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;

  try {
    const keyPair = await subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign', 'verify'],
    );
    const publicJwk = (await subtle.exportKey('jwk', keyPair.publicKey)) as Record<string, unknown>;
    let seq = 0;

    return {
      publicJwk,
      async sign(data: unknown): Promise<{ raw: string; sig: string } | null> {
        try {
          seq += 1;
          const raw = JSON.stringify({ seq, ts: Date.now(), data });
          const encoded = new TextEncoder().encode(raw);
          const sigBuf = await subtle.sign(
            { name: 'ECDSA', hash: 'SHA-256' },
            keyPair.privateKey,
            encoded,
          );
          return { raw, sig: bytesToBase64(new Uint8Array(sigBuf)) };
        } catch {
          return null;
        }
      },
    };
  } catch {
    return null;
  }
}

const verifiedKeyCache = new Map<string, CryptoKey>();

async function importPublicVerifyKey(jwk: Record<string, unknown>): Promise<CryptoKey | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const cacheKey = JSON.stringify(jwk);
  const existing = verifiedKeyCache.get(cacheKey);
  if (existing) return existing;

  try {
    const key = await subtle.importKey(
      'jwk',
      jwk as JsonWebKey,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    if (verifiedKeyCache.size > 32) {
      verifiedKeyCache.clear();
    }
    verifiedKeyCache.set(cacheKey, key);
    return key;
  } catch {
    return null;
  }
}

/**
 * Structural validation for incoming `StageState` frames received over live Broadcast.
 * Rejects malformed payloads or extreme timestamps so corrupted frames cannot crash React trees.
 */
export function isValidBroadcastStage(raw: unknown): raw is StageState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const st = raw as Partial<StageState>;
  if (
    typeof st.updatedAt !== 'number' ||
    !Number.isFinite(st.updatedAt) ||
    st.updatedAt > Date.now() + 30_000
  ) {
    return false;
  }
  if (!st.payload || typeof st.payload !== 'object' || Array.isArray(st.payload)) return false;
  const p = st.payload as { kind?: unknown; data?: unknown };
  if (typeof p.kind !== 'string' || !VALID_STAGE_KINDS.has(p.kind)) return false;
  if (!p.data || typeof p.data !== 'object' || Array.isArray(p.data)) return false;

  if (p.kind === 'canvas') {
    const canvasData = p.data as { pages?: unknown; activePageIndex?: unknown };
    if (!Array.isArray(canvasData.pages) || canvasData.pages.length === 0) return false;
    if (
      typeof canvasData.activePageIndex !== 'number' ||
      !Number.isInteger(canvasData.activePageIndex)
    ) {
      return false;
    }
  }
  return true;
}

export async function verifySignedBroadcast<T>(
  envelope: unknown,
  publicJwk: Record<string, unknown> | undefined,
  minSeq: number,
): Promise<{ seq: number; ts: number; data: T } | null> {
  if (!publicJwk || !envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    return null;
  }
  const { raw, sig } = envelope as { raw?: unknown; sig?: unknown };
  if (typeof raw !== 'string' || typeof sig !== 'string' || raw.length === 0 || sig.length === 0) {
    return null;
  }

  const key = await importPublicVerifyKey(publicJwk);
  const sigBytes = base64ToBytes(sig);
  const subtle = globalThis.crypto?.subtle;
  if (!key || !sigBytes || !subtle) return null;

  try {
    const encoded = new TextEncoder().encode(raw);
    const sigCopy = Uint8Array.from(sigBytes);
    const ok = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      sigCopy.buffer,
      encoded,
    );
    if (!ok) return null;

    const parsed = JSON.parse(raw) as { seq?: unknown; ts?: unknown; data?: T };
    if (
      typeof parsed.seq !== 'number' ||
      !Number.isInteger(parsed.seq) ||
      parsed.seq <= minSeq ||
      typeof parsed.ts !== 'number' ||
      !Number.isFinite(parsed.ts) ||
      parsed.ts > Date.now() + 30_000
    ) {
      return null;
    }
    return { seq: parsed.seq, ts: parsed.ts, data: parsed.data as T };
  } catch {
    return null;
  }
}
