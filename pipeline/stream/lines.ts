// Streaming zstd → lines as Buffers (no string decoding here: most bytes are full states the pipeline never needs).
import { createReadStream } from 'node:fs';
import { createZstdDecompress } from 'node:zlib';
import type { Readable } from 'node:stream';

const LF = 0x0a;
const CR = 0x0d;

/** Decompressed stream of a `.zst` file (Node 24's built-in zstd, DATA §2). */
export function openZstdFile(path: string, chunkSize = 1 << 20): Readable {
  return createReadStream(path, { highWaterMark: 1 << 20 }).pipe(createZstdDecompress({ chunkSize }));
}

/** Decompresses an in-memory zstd frame as a stream (tests, fixtures). */
export function zstdStreamFrom(compressed: Uint8Array, chunkSize = 1 << 16): Readable {
  const z = createZstdDecompress({ chunkSize });
  z.end(compressed);
  return z;
}

export interface LineStats {
  lines: number;
  bytes: number;
  maxLineBytes: number;
}

/**
 * Calls `onLine` for every non-empty line (without the line break). Lines that span chunks are joined once; the
 * Buffer passed to `onLine` is only valid during the call.
 */
export async function forEachLine(source: AsyncIterable<Uint8Array>, onLine: (line: Buffer) => void): Promise<LineStats> {
  const stats: LineStats = { lines: 0, bytes: 0, maxLineBytes: 0 };
  let parts: Buffer[] = [];
  const emit = (line: Buffer) => {
    let end = line.length;
    if (end > 0 && line[end - 1] === CR) end--;
    if (end === 0) return;
    const l = end === line.length ? line : line.subarray(0, end);
    stats.lines++;
    stats.bytes += l.length + 1;
    if (l.length > stats.maxLineBytes) stats.maxLineBytes = l.length;
    onLine(l);
  };
  for await (const raw of source) {
    const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
    let start = 0;
    for (;;) {
      const nl = chunk.indexOf(LF, start);
      if (nl < 0) {
        if (start < chunk.length) parts.push(chunk.subarray(start));
        break;
      }
      if (parts.length > 0) {
        parts.push(chunk.subarray(start, nl));
        emit(Buffer.concat(parts));
        parts = [];
      } else emit(chunk.subarray(start, nl));
      start = nl + 1;
    }
  }
  if (parts.length > 0) emit(Buffer.concat(parts));
  return stats;
}
