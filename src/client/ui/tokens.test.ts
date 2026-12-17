import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COLOR, PLAYER_COLORS } from './tokens.ts';

const css = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');
const root = css.slice(0, css.indexOf('@media'));
const cssVar = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(root)?.[1]?.toLowerCase();

const NAMES: Record<keyof typeof COLOR, string> = {
  bg: 'bg', bg2: 'bg-2', panel: 'panel', panel2: 'panel-2', raised: 'raised', mapBg: 'map-bg', line: 'line', line2: 'line-2',
  line3: 'line-3', ink: 'ink', ink2: 'ink-2', ink3: 'ink-3', ink4: 'ink-4', ink5: 'ink-5', c9: 'c9', c9Ink: 'c9-ink', opp: 'opp',
  oppInk: 'opp-ink', oppInk2: 'opp-ink-2', good: 'good', warn: 'warn', crit: 'crit',
};

test('tokens.ts mirrors tokens.css', () => {
  for (const [key, name] of Object.entries(NAMES) as [keyof typeof COLOR, string][]) {
    assert.equal(cssVar(name), COLOR[key].toLowerCase(), `--${name}`);
  }
  PLAYER_COLORS.forEach((c, i) => assert.equal(cssVar(`p${i + 1}`), c.toLowerCase(), `--p${i + 1}`));
});
