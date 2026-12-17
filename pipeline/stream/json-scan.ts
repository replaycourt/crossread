// Byte-level scanning of JSON inside UTF-8 buffers, so the pipeline can read the few keys it needs from a 1 MB
// full-state envelope without JSON.parse of the whole line (DATA §11: 88 % of the bytes are full states).
// All offsets are byte offsets into the buffer. Input is trusted to be valid JSON (GRID feeds); on a malformed
// value the functions throw, and the caller falls back to JSON.parse of the whole line.

const QUOTE = 0x22;
const BACKSLASH = 0x5c;
const LBRACE = 0x7b;
const RBRACE = 0x7d;
const LBRACKET = 0x5b;
const RBRACKET = 0x5d;
const COMMA = 0x2c;
const COLON = 0x3a;

function isWs(c: number): boolean {
  return c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09;
}

export function skipWs(buf: Uint8Array, i: number): number {
  while (i < buf.length && isWs(buf[i]!)) i++;
  return i;
}

/** Offset just after the closing quote of the string whose opening quote is at `start`. */
export function stringEnd(buf: Uint8Array, start: number): number {
  if (buf[start] !== QUOTE) throw new Error(`expected string at ${start}`);
  for (let i = start + 1; i < buf.length; i++) {
    const c = buf[i]!;
    if (c === BACKSLASH) i++;
    else if (c === QUOTE) return i + 1;
  }
  throw new Error('unterminated string');
}

/** Offset just after the JSON value that starts at `start` (after optional whitespace). */
export function valueEnd(buf: Uint8Array, start: number): number {
  let i = skipWs(buf, start);
  const first = buf[i];
  if (first === QUOTE) return stringEnd(buf, i);
  if (first === LBRACE || first === LBRACKET) {
    let depth = 0;
    for (; i < buf.length; i++) {
      const c = buf[i]!;
      if (c === QUOTE) {
        i = stringEnd(buf, i) - 1;
      } else if (c === LBRACE || c === LBRACKET) depth++;
      else if (c === RBRACE || c === RBRACKET) {
        depth--;
        if (depth === 0) return i + 1;
      }
    }
    throw new Error('unterminated container');
  }
  // number, true, false, null
  while (i < buf.length) {
    const c = buf[i]!;
    if (c === COMMA || c === RBRACE || c === RBRACKET || isWs(c)) break;
    i++;
  }
  return i;
}

const decoder = new TextDecoder();

export function decode(buf: Uint8Array, start: number, end: number): string {
  return decoder.decode(buf.subarray(start, end));
}

export function parseSlice(buf: Uint8Array, start: number, end: number): unknown {
  return JSON.parse(decode(buf, start, end));
}

/**
 * Which keys of an object to read: `true` parses the value, a nested Pick descends into an object value.
 * Keys not listed are skipped. Reading stops as soon as every listed key was read (no scan past it).
 */
export interface Pick {
  [key: string]: true | Pick;
}

function countKeys(pick: Pick): number {
  return Object.keys(pick).length;
}

function readKey(buf: Uint8Array, start: number): { key: string; end: number } {
  const end = stringEnd(buf, start);
  let plain = true;
  for (let i = start + 1; i < end - 1; i++) if (buf[i] === BACKSLASH) plain = false;
  const key = plain ? decode(buf, start + 1, end - 1) : (JSON.parse(decode(buf, start, end)) as string);
  return { key, end };
}

/**
 * Reads the listed keys of the object starting at `start`. Returns the picked values; `end` is the offset after the
 * object, or -1 when reading stopped early because every listed key was found (only when `mayStop`).
 * A nested pick may itself stop early only when it is the last key still wanted, so later keys are never missed.
 */
export function pickObject(
  buf: Uint8Array,
  start: number,
  pick: Pick,
  mayStop = true,
): { value: Record<string, unknown>; end: number } {
  let i = skipWs(buf, start);
  if (buf[i] !== LBRACE) throw new Error(`expected object at ${i}`);
  i++;
  const value: Record<string, unknown> = {};
  let remaining = countKeys(pick);
  for (;;) {
    i = skipWs(buf, i);
    if (buf[i] === RBRACE) return { value, end: i + 1 };
    if (buf[i] === COMMA) {
      i++;
      continue;
    }
    const { key, end: keyEnd } = readKey(buf, i);
    i = skipWs(buf, keyEnd);
    if (buf[i] !== COLON) throw new Error(`expected ':' at ${i}`);
    i = skipWs(buf, i + 1);
    const want = remaining > 0 ? pick[key] : undefined;
    if (want === undefined) {
      i = valueEnd(buf, i);
      continue;
    }
    remaining--;
    if (want === true || buf[i] !== LBRACE) {
      const end = valueEnd(buf, i);
      value[key] = parseSlice(buf, i, end);
      i = end;
    } else {
      const sub = pickObject(buf, i, want, mayStop && remaining === 0);
      value[key] = sub.value;
      if (sub.end < 0) return { value, end: -1 };
      i = sub.end;
    }
    if (remaining === 0 && mayStop) return { value, end: -1 };
  }
}

/** Index of `needle` in `buf` within [from, to), or -1. */
export function indexWithin(buf: Buffer, needle: Buffer, from: number, to: number): number {
  const at = buf.indexOf(needle, from);
  return at >= 0 && at + needle.length <= to ? at : -1;
}
