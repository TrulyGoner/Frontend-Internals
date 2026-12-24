import type { InputMode, Locale, ShareEnvelope } from '@shared/lib';

export const HASH_PREFIX = '#v1=';
export const MAX_RAW_HASH_LENGTH = 16_384;
export const MAX_DECOMPRESSED_BYTES = 65_536;

export type DecodeResult<TInput = unknown> =
  | { ok: true; envelope: ShareEnvelope<TInput> }
  | { ok: false; reason: 'empty' | 'too_large' | 'corrupt' | 'unsupported_version' };

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(input)) {
    throw new Error('invalid base64url chars');
  }
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  await writer.write(bytes as BufferSource);
  await writer.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function inflateRawWithLimit(bytes: Uint8Array, limit: number): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const writePromise = writer.write(bytes as BufferSource).then(() => writer.close());

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new Error('decompressed_limit_exceeded');
    }
    chunks.push(value);
  }
  await writePromise;

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function encodeShareHash<TInput>(envelope: ShareEnvelope<TInput>): Promise<string> {
  const json = JSON.stringify(envelope);
  const raw = new TextEncoder().encode(json);
  const compressed = await deflateRaw(raw);
  const encoded = bytesToBase64Url(compressed);
  if (encoded.length > MAX_RAW_HASH_LENGTH) {
    throw new Error('encoded hash exceeds limit');
  }
  return `${HASH_PREFIX}${encoded}`;
}

export async function decodeShareHash(hash: string): Promise<DecodeResult> {
  if (!hash || !hash.startsWith(HASH_PREFIX)) {
    return { ok: false, reason: hash ? 'corrupt' : 'empty' };
  }
  const payload = hash.slice(HASH_PREFIX.length);
  if (payload.length === 0) return { ok: false, reason: 'corrupt' };
  if (payload.length > MAX_RAW_HASH_LENGTH) return { ok: false, reason: 'too_large' };

  let parsed: unknown;
  try {
    const compressed = base64UrlToBytes(payload);
    const inflated = await inflateRawWithLimit(compressed, MAX_DECOMPRESSED_BYTES);
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(inflated));
  } catch (err) {
    if (err instanceof Error && err.message === 'decompressed_limit_exceeded') {
      return { ok: false, reason: 'too_large' };
    }
    return { ok: false, reason: 'corrupt' };
  }

  if (!isPlainObject(parsed)) return { ok: false, reason: 'corrupt' };
  const v = parsed.v;
  if (v !== 1) return { ok: false, reason: 'unsupported_version' };

  const m = parsed.m;
  const mode = parsed.mode ?? 'declarative';
  const lang = parsed.lang ?? 'ru';
  const s = parsed.s ?? 0;

  if (
    typeof m !== 'string' ||
    m.length === 0 ||
    m.length > 64 ||
    (mode !== 'declarative' && mode !== 'code') ||
    (lang !== 'ru' && lang !== 'en') ||
    typeof s !== 'number' ||
    !Number.isInteger(s) ||
    s < 0 ||
    !('i' in parsed)
  ) {
    return { ok: false, reason: 'corrupt' };
  }

  return {
    ok: true,
    envelope: {
      v: 1,
      m,
      mode: mode as InputMode,
      lang: lang as Locale,
      s,
      i: parsed.i,
    },
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}
