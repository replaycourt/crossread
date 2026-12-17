// Small upper-case tags (mockup .tag): ESTIMATED, thin, flagged by GRID, lead not proof, borrowed.
import type { ComponentChildren } from 'preact';

export type TagKind = 'plain' | 'est' | 'thin' | 'flagged' | 'lead' | 'borrowed' | 'c9' | 'opp' | 'good';

const DEFAULT_TEXT: Partial<Record<TagKind, string>> = {
  est: 'estimated',
  thin: 'thin',
  flagged: 'flagged by GRID',
  lead: 'lead, not proof',
  borrowed: 'borrowed, not validated',
};

const TITLES: Partial<Record<TagKind, string>> = {
  est: 'Estimated from aim and a calibrated distance; the halo is the measured error.',
  thin: 'Too few rounds or maps to rank: shown, never used in a headline.',
  flagged: 'GRID marked this session invalid; it passes our checks and is used, never as a backtest target.',
  lead: 'The two compared intervals overlap: worth checking, not proven.',
  borrowed: 'Uses the calibration of a similar ability; not validated on its own damage events.',
};

export function Tag({ kind = 'plain', children, title }: { kind?: TagKind; children?: ComponentChildren; title?: string }) {
  return (
    <span class={`tag tag-${kind}`} title={title ?? TITLES[kind]}>
      {children ?? DEFAULT_TEXT[kind]}
    </span>
  );
}

/** "thin: 2 maps" (SPEC §2.7). */
export function ThinTag({ maps, rounds }: { maps?: number; rounds?: number }) {
  const what = maps !== undefined ? `${maps} map${maps === 1 ? '' : 's'}` : rounds !== undefined ? `${rounds} rounds` : '';
  return <Tag kind="thin">{what ? `thin: ${what}` : 'thin'}</Tag>;
}
