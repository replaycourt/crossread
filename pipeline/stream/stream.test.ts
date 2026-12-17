import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { zstdCompressSync } from 'node:zlib';
import { pickObject, valueEnd } from './json-scan.ts';
import { revertedIdOf, scanLine } from './envelope.ts';
import { forEachLine, zstdStreamFrom } from './lines.ts';

const buf = (s: string) => Buffer.from(s, 'utf8');

test('valueEnd skips strings with braces, escapes and unicode', () => {
  const text = '{"a":"}{\\"]","b":[1,{"c":"ü"}],"d":true} tail';
  const b = buf(text);
  assert.equal(b.toString('utf8', 0, valueEnd(b, 0)), '{"a":"}{\\"]","b":[1,{"c":"ü"}],"d":true}');
  assert.equal(valueEnd(buf('-12.5e3,'), 0), 7);
  assert.equal(valueEnd(buf('null}'), 0), 4);
});

test('pickObject reads only the listed keys and stops after the last one', () => {
  const b = buf('{"id":"e1","type":"t","actor":{"type":"game","id":"g","stateDelta":{"x":1},"state":{"huge":[1,2,3]}},"target":{"id":"r-1","state":{}},"later":BROKEN');
  const { value, end } = pickObject(b, 0, { id: true, actor: { id: true, stateDelta: true }, target: { id: true } });
  assert.deepEqual(value, { id: 'e1', actor: { id: 'g', stateDelta: { x: 1 } }, target: { id: 'r-1' } });
  assert.equal(end, -1); // never reached the malformed tail
});

test('a nested pick that is not the last wanted key reads to its end, so later keys are found', () => {
  const b = buf('{"actor":{"id":"a","state":{"deep":{"x":[1,2]}}},"target":{"id":"t"}}');
  const { value } = pickObject(b, 0, { actor: { id: true }, target: { id: true } });
  assert.deepEqual(value, { actor: { id: 'a' }, target: { id: 't' } });
});

test('scanLine finds every event, its type, full-state flag and reverted id', () => {
  const ev1 = '{"id":"e1","includesFullState":true,"type":"round-ended-freezetime","actor":{"type":"round","id":"round-1"},"action":"ended","target":{"type":"freezetime","id":"f"},"seriesStateDelta":{},"seriesState":{"games":[{"teams":[{"type":"x-y-z"}]}]}}';
  const ev2 = '{"id":"e2","includesFullState":false,"type":"player-!killed-player","actor":{"type":"player","id":"p"},"action":"!killed","target":{"type":"player","id":"q"},"seriesStateDelta":{},"seriesState":{},"revertedEventId":"e0"}';
  const line = buf(`{"id":"env","correlationId":"c","occurredAt":"2026-01-01T00:00:01.500Z","seriesId":"9","sequenceNumber":42,"events":[${ev1},${ev2}]}`);
  const s = scanLine(line);
  assert.ok(s);
  assert.equal(s.sequenceNumber, 42);
  assert.equal(s.at, Date.parse('2026-01-01T00:00:01.500Z'));
  assert.deepEqual(s.slots.map((x) => [x.id, x.type, x.full]), [['e1', 'round-ended-freezetime', true], ['e2', 'player-!killed-player', false]]);
  assert.equal(revertedIdOf(line, s.slots[0]!), undefined);
  assert.equal(revertedIdOf(line, s.slots[1]!), 'e0');
});

test('scanLine returns null for an unexpected layout (caller parses the whole line)', () => {
  assert.equal(scanLine(buf('{"occurredAt":"2026-01-01T00:00:00Z","seriesId":"1","sequenceNumber":1,"events":[{"type":"a-b-c","includesFullState":false,"id":"x"}]}')), null);
  assert.equal(scanLine(buf('{"events":[]}')), null);
});

test('forEachLine joins lines across chunks, strips CR and skips empty lines', async () => {
  const chunks = ['{"a":1}\r\n{"b"', ':2}\n\n', '{"c":', '3}'].map((s) => buf(s));
  const lines: string[] = [];
  const stats = await forEachLine(Readable.from(chunks), (l) => lines.push(l.toString()));
  assert.deepEqual(lines, ['{"a":1}', '{"b":2}', '{"c":3}']);
  assert.equal(stats.lines, 3);
  assert.equal(stats.maxLineBytes, 7);
});

test('zstd stream with tiny output chunks yields the original lines', async () => {
  const original = Array.from({ length: 50 }, (_, i) => JSON.stringify({ i, pad: 'x'.repeat(i * 37) }));
  const lines: string[] = [];
  await forEachLine(zstdStreamFrom(zstdCompressSync(buf(original.join('\n'))), 64), (l) => lines.push(l.toString()));
  assert.deepEqual(lines, original);
});
