// Cheap scan of one envelope line (DATA §2): header fields and, per event, its byte range, type and full-state flag,
// found with native Buffer.indexOf only. GRID writes every event as
//   {"id":"…","includesFullState":<bool>,"type":"<actor>-<action>-<target>","actor":…,"action":…,"target":…,
//    "seriesStateDelta":…,"seriesState":…[,"revertedEventId":"…"]}
// (key order verified on the sample; `revertedEventId` only on `!` events). The key "includesFullState" occurs only
// at event level, so its occurrences delimit the events. When a line does not look like this, `scanLine` returns
// null and the caller parses the whole line.

const INCLUDES = Buffer.from('"includesFullState":');
const TYPE_AFTER_TRUE = Buffer.from('true,"type":"');
const TYPE_AFTER_FALSE = Buffer.from('false,"type":"');
const EVENT_OPEN = Buffer.from('{"id":"');
const REVERTED = Buffer.from('"revertedEventId":"');
const QUOTE = 0x22;

export interface EventSlot {
  /** Offset of the event's opening brace. */
  start: number;
  /** Search bound: the next event's start, or the line end. */
  bound: number;
  id: string;
  type: string;
  full: boolean;
}

export interface ScannedLine {
  seriesId: string;
  sequenceNumber: number;
  /** Envelope `occurredAt` as epoch milliseconds. */
  at: number;
  slots: EventSlot[];
}

const HEAD_BYTES = 512;
const RE_OCCURRED = /"occurredAt":"([^"]+)"/;
const RE_SERIES = /"seriesId":"([^"]*)"/;
const RE_SEQ = /"sequenceNumber":(\d+)/;

function startsWithAt(buf: Buffer, at: number, needle: Buffer): boolean {
  if (at + needle.length > buf.length) return false;
  for (let i = 0; i < needle.length; i++) if (buf[at + i] !== needle[i]) return false;
  return true;
}

function readQuoted(buf: Buffer, from: number): { text: string; end: number } | null {
  const end = buf.indexOf(QUOTE, from);
  if (end < 0) return null;
  return { text: buf.toString('utf8', from, end), end };
}

export function scanLine(line: Buffer): ScannedLine | null {
  const head = line.toString('latin1', 0, Math.min(HEAD_BYTES, line.length));
  const occurred = RE_OCCURRED.exec(head)?.[1];
  const seq = RE_SEQ.exec(head)?.[1];
  const series = RE_SERIES.exec(head)?.[1];
  if (occurred === undefined || seq === undefined || series === undefined) return null;
  const at = Date.parse(occurred);
  if (!Number.isFinite(at)) return null;

  const slots: EventSlot[] = [];
  let from = 0;
  for (;;) {
    const p = line.indexOf(INCLUDES, from);
    if (p < 0) break;
    const v = p + INCLUDES.length;
    let full: boolean;
    let typeAt: number;
    if (startsWithAt(line, v, TYPE_AFTER_TRUE)) {
      full = true;
      typeAt = v + TYPE_AFTER_TRUE.length;
    } else if (startsWithAt(line, v, TYPE_AFTER_FALSE)) {
      full = false;
      typeAt = v + TYPE_AFTER_FALSE.length;
    } else return null;
    const type = readQuoted(line, typeAt);
    if (!type) return null;
    const start = line.lastIndexOf(EVENT_OPEN, p);
    if (start < 0 || p - start > 200) return null;
    const id = readQuoted(line, start + EVENT_OPEN.length);
    if (!id || id.end + 2 !== p) return null; // `…"id":"<id>","includesFullState"`
    slots.push({ start, bound: line.length, id: id.text, type: type.text, full });
    from = type.end;
  }
  for (let i = 0; i + 1 < slots.length; i++) slots[i]!.bound = slots[i + 1]!.start;
  return { seriesId: series, sequenceNumber: Number(seq), at, slots };
}

/** `revertedEventId` of the event in `slot`, if the event has one. */
export function revertedIdOf(line: Buffer, slot: EventSlot): string | undefined {
  const p = line.indexOf(REVERTED, slot.start);
  if (p < 0 || p >= slot.bound) return undefined;
  return readQuoted(line, p + REVERTED.length)?.text;
}
