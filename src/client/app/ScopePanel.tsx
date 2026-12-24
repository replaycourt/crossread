// The Board's left column (SPEC §2.2, mockup .rail): Scope, Roster era, Evidence, Layers (B's switches go in the
// `layers` slot), Rounds filter and the Landing model card. Every part reads the live matchup itself.
import type { ComponentChildren } from 'preact';
import type { ModelCard } from '../../shared/contract/index.ts';
import { Cap, Chip, ChipGroup, KV, Skeleton, SkeletonLines, Tag, fmtDate, fmtInt, fmtMetres, mapName, plural, sideWord, otherSide } from '../ui/index.ts';
import { modelCard } from './data.ts';
import { patchRange } from '../ui/format.ts';
import { matchup, type Matchup } from './matchup.ts';
import { openPicker } from './MatchupPicker.tsx';
import { patchCaption, type BuyFilter, type EraOption } from './route.ts';
import type { TeamScope } from './select.ts';
import { linkTo, setParam, setScope, useParam } from './store.ts';

function useReady(): Matchup | null {
  const m = matchup.value;
  return m.state === 'ready' ? m.data : null;
}

export function ScopeChips() {
  const m = useReady();
  const s = m?.scope;
  return (
    <div class="rail-block" data-qa="scope">
      <Cap>Scope</Cap>
      <div class="chip-row">
        <Chip on label="Opponent" value={m?.opp.team.name ?? '…'} onClick={() => openPicker('opp')} aria-haspopup="dialog" title="Choose the opponent" />
        <Chip on label="Map" value={s ? mapName(s.map) : '…'} onClick={() => openPicker('map')} aria-haspopup="dialog" title="Choose the map" />
        <Chip on label="They" value={s ? (s.side === 'def' ? 'defend' : 'attack') : '…'} onClick={() => s && setScope({ side: otherSide(s.side) })} title="Swap sides" />
        <Chip on label="We" value={s ? (s.side === 'def' ? 'attack' : 'defend') : '…'} onClick={() => s && setScope({ side: otherSide(s.side) })} title="Swap sides" />
      </div>
    </div>
  );
}

const ERA_LABEL: Record<EraOption, string> = { current: 'Current five (≥ 4 of 5)', exact: 'Exact five', all: 'All maps' };
const ERA_SHORT: Record<EraOption, string> = { current: '≥ 4 of 5', exact: 'Exact', all: 'All' };

/** Which team the rail's roster and rounds describe: the opponent, or the home team in the Board's "Scout yourself". */
export type Scouted = 'opp' | 'home';

function eraSentence(m: Matchup, scouted: Scouted = 'opp'): string {
  const o = scouted === 'home' ? m.home : m.opp;
  const since = o.era.start ? `Since ${fmtDate(o.era.start)}.` : '';
  const ex = o.era.excluded.length;
  const map = mapName(m.scope.map);
  if (o.era.mode === 'all') return `Every ${map} map of ${o.team.name} counts, whatever the lineup.`;
  if (ex === 0) return `${since} All ${plural(o.games.length, `${map} map`)} in the data are with this lineup.`.trim();
  const d = o.era.latestExcludedDiff;
  const lineup = d ? `The ${new Date(d.date).getUTCFullYear()} lineup (${d.different} of ${d.of} players different)` : 'Earlier lineups';
  return `${since} ${lineup} is kept out of every number: ${plural(ex, `${map} map`)} excluded.`.trim();
}

export function RosterEraCard({ scouted = 'opp', recolour }: { scouted?: Scouted; recolour?: ((c: string) => string) | undefined } = {}) {
  const m = useReady();
  const picked = useParam('player');
  if (!m) {
    return (
      <div class="panel panel-inset era-card" aria-busy="true" data-qa="roster-era">
        <Cap>Roster era</Cap>
        <SkeletonLines lines={5} last="80%" />
      </div>
    );
  }
  const o = scouted === 'home' ? m.home : m.opp;
  const only = o.lineup.some((p) => p.name === picked) ? picked : '';
  return (
    <div class="panel panel-inset era-card" data-qa="roster-era">
      <div class="era-head">
        <Cap>Roster era</Cap>
        <ChipGroup<EraOption>
          label="Roster era"
          variant="segmented"
          value={o.era.mode}
          options={(['current', 'exact', 'all'] as const).map((v) => ({ value: v, label: ERA_SHORT[v], title: ERA_LABEL[v] }))}
          onChange={(v) => setScope({ era: v })}
        />
      </div>
      <div>
        {o.lineup.map((p) => (
          <button
            type="button" key={p.name} data-qa="player-filter" aria-pressed={only === p.name}
            class={['era-player', only === p.name ? 'on' : '', only && only !== p.name ? 'off' : ''].filter(Boolean).join(' ')}
            title={only === p.name ? 'Show every player on the map again' : `Show only ${p.name}${p.agent ? ` (${p.agent})` : ''} on the map and the round clock`}
            onClick={() => setParam('player', only === p.name ? null : p.name)}
          >
            <span class="dot" style={{ background: recolour ? recolour(p.color) : p.color }} aria-hidden="true" />
            {p.name}
            <span class={['ag', p.agent ? '' : 'none'].filter(Boolean).join(' ')}>{p.agent ?? `no ${m.scope.map} map`}</span>
          </button>
        ))}
      </div>
      {only && <button type="button" class="era-clear" onClick={() => setParam('player', null)}>Map shows only {only}. Show all five</button>}
      <div class="note">{eraSentence(m, scouted)}</div>
    </div>
  );
}

export function EvidenceCard() {
  const m = useReady();
  if (!m) {
    return (
      <div class="rail-block" aria-busy="true" data-qa="evidence">
        <Cap>Evidence</Cap>
        <SkeletonLines lines={5} />
      </div>
    );
  }
  const { opp, home } = m;
  return (
    <div class="rail-block" data-qa="evidence">
      <Cap>Evidence</Cap>
      <KV
        rows={[
          [`${opp.team.name} ${sideWord(opp.side)}`, plural(opp.rounds.length, 'round')],
          ['maps · opponents', `${opp.maps} · ${opp.opponents}`],
          ['patches', <PatchFilter key="patch" t={opp} patch={m.scope.patch} />],
          [`${home.team.name} ${sideWord(home.side)}`, plural(home.rounds.length, 'round'), 'gap'],
          ['maps · patches', `${home.maps} · ${home.patches}`],
        ]}
      />
    </div>
  );
}

const BUY_LABEL: Record<BuyFilter, string> = { all: 'All buys', full: 'Full buy', ecoforce: 'Eco · force', pistol: 'Pistol' };

export function RoundsFilter({ scouted = 'opp' }: { scouted?: Scouted } = {}) {
  const m = useReady();
  if (!m) {
    return (
      <div class="rail-block" aria-busy="true" data-qa="round-filter">
        <Cap>Rounds</Cap>
        <div class="chip-row"><Skeleton w={96} h={30} r={15} /><Skeleton w={84} h={30} r={15} /><Skeleton w={92} h={30} r={15} /></div>
      </div>
    );
  }
  const t = scouted === 'home' ? m.home : m.opp;
  const c = t.buyCounts;
  return (
    <div class="rail-block" data-qa="round-filter">
      <Cap>Rounds</Cap>
      <ChipGroup<BuyFilter>
        label={`Rounds by ${t.team.name}'s buy`}
        value={m.scope.buy}
        options={(['all', 'full', 'ecoforce', 'pistol'] as const).map((v) => ({
          value: v,
          label: BUY_LABEL[v],
          count: c[v],
          thin: c[v] > 0 && c[v] < 10,
          disabled: c[v] === 0 && v !== 'all',
          title: `${fmtInt(c[v])} ${sideWord(t.side)} rounds of ${t.team.name} (${BUY_LABEL[v].toLowerCase()}, by their own loadout at the barrier drop)`,
        }))}
        onChange={(v) => setScope({ buy: v })}
      />
    </div>
  );
}

/** The patches in scope as a menu ("since 12.08"); it cuts both teams' rounds. Open ranges only, so the home team's later maps stay in. */
function PatchFilter({ t, patch }: { t: TeamScope; patch: string }) {
  const since = t.sincePatch.slice(1).reverse(); // the oldest patch is the same as all of them
  if (since.length === 0 && patch === 'all') return <>{t.patches}</>;
  const listed = patch === 'all' || since.some((p) => `${p.patch}-` === patch);
  return (
      <select
        class={['patch-filter', patch === 'all' ? '' : 'on'].filter(Boolean).join(' ')} data-qa="patch-filter" value={patch}
        aria-label="Patches in scope" title="Count only rounds since a patch (both teams)"
        onChange={(e) => setScope({ patch: e.currentTarget.value })}
      >
        <option value="all">{patchRange(t.sincePatch.map((p) => p.patch))}</option>
        {!listed && <option value={patch}>{patchCaption(patch).replace(/^ · /, '')}</option>}
        {since.map((p) => <option key={p.patch} value={`${p.patch}-`}>since {p.patch} ({fmtInt(p.rounds)})</option>)}
      </select>
  );
}

/** Summary of the landing calibration for the card: thrown/bolt abilities calibrated on their own damage events. */
export function landingSummary(card: ModelCard, hz: 1 | 5 = 5): { pairs: number; abilities: number; p50: [number, number]; p80: [number, number]; outlier?: { name: string; agent: string; p50: number } } | null {
  const own = card.entries.filter((e) => e.hz === hz && e.method === 'calibrated' && e.pairs > 0);
  if (own.length === 0) return null;
  // one ability far off the rest (Raze's rocket) is named instead of stretching the range of all the others
  const sorted = [...own].sort((a, b) => a.p50 - b.p50);
  const last = sorted.at(-1)!;
  const outlier = sorted.length > 2 && last.p50 > 1.5 * sorted.at(-2)!.p50 ? last : undefined;
  const p50 = (outlier ? sorted.slice(0, -1) : sorted).map((e) => e.p50);
  const p80 = own.map((e) => e.p80);
  return {
    pairs: own.reduce((a, e) => a + e.pairs, 0),
    abilities: own.length,
    p50: [Math.min(...p50), Math.max(...p50)],
    p80: [Math.min(...p80), Math.max(...p80)],
    ...(outlier ? { outlier: { name: outlier.name, agent: outlier.agent, p50: outlier.p50 } } : {}),
  };
}

export function LandingModelCard() {
  const mc = modelCard.value;
  const sum5 = mc.state === 'ready' ? landingSummary(mc.data, 5) : null;
  return (
    <div class="panel panel-inset landing-card" data-qa="landing-model">
      <div class="cap">Landing model <Tag kind="est">estimated</Tag></div>
      {mc.state === 'loading' && <SkeletonLines lines={3} />}
      {mc.state !== 'loading' && (
        <div class="note">
          {sum5
            ? <>Aim plus a distance calibrated on {fmtInt(sum5.pairs)} damage events; held-out median error {fmtMetres(sum5.p50[0]).replace(' m', '')}–{fmtMetres(sum5.p50[1])} by ability{sum5.outlier && <> ({sum5.outlier.name} {fmtMetres(sum5.outlier.p50)})</>}, drawn as halos. Map-targeted abilities get none. </>
            : <>Aim plus a calibrated distance, drawn with its measured error as a halo. Map-targeted abilities never get a fake point. </>}
          <a class="more" href={linkTo('method', {}, { sec: 'landing' })}>Model card</a>
        </div>
      )}
    </div>
  );
}

/**
 * The whole rail. B passes its layer switches; the rail scrolls inside its panel at 1366×768. `scouted` = 'home' (the
 * Board's "Scout yourself") puts the home team's roster and buy counts in the rail, `recolour` its player colours.
 */
export function ScopePanel({ layers, class: cls, scouted = 'opp', recolour }: { layers?: ComponentChildren; class?: string; scouted?: Scouted; recolour?: ((c: string) => string) | undefined }) {
  return (
    <aside class={['panel', 'panel-scroll', 'scope-rail', cls ?? ''].filter(Boolean).join(' ')} aria-label="Scope and evidence" data-qa="scope-rail">
      <ScopeChips />
      <RosterEraCard scouted={scouted} recolour={recolour} />
      <EvidenceCard />
      {layers && (
        <div class="rail-block" data-qa="layers">
          <Cap>Layers</Cap>
          {layers}
        </div>
      )}
      <RoundsFilter scouted={scouted} />
      <LandingModelCard />
    </aside>
  );
}
