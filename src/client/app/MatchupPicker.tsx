// Matchup picker (SPEC §2.1), a drawer from the matchup line: the featured matchups first (one click each, with a hook
// from the index), then home team, side, map and the opponent list grouped by circuit, "faced <home> most recently"
// first, each with its data depth per map.
import { computed, signal } from '@preact/signals';
import { useMemo, useState } from 'preact/hooks';
import { MAP_IDS, type IndexTeam, type MapId } from '../../shared/contract/index.ts';
import { ChipGroup, Drawer, Glyph, Tag, fmtDate, mapName, type ChipOption } from '../ui/index.ts';
import { HOME_TEAMS, index, teamById } from './data.ts';
import { featuredItems, isCurrent } from './featured.ts';
import { applyFeatured } from './Help.tsx';
import { deepestMap } from './matchup.ts';
import { scope, setScope } from './store.ts';
import type { Scope } from './route.ts';

/** Which part of the picker to focus: the opponent list or the map row. */
export const pickerOpen = signal<false | 'opp' | 'map'>(false);
export function openPicker(focus: 'opp' | 'map' = 'opp'): void {
  pickerOpen.value = focus;
}

const CIRCUIT_ORDER = ['Game Changers NA', 'Game Changers', 'VCT Americas', 'VALORANT Masters'];

/** Display label of a circuit ("VALORANT Masters" → "Masters"; other GC regions keep their names). */
export function circuitLabel(circuit: string): string {
  if (circuit === 'VALORANT Masters') return 'Masters';
  return circuit;
}

function circuitRank(c: string): number {
  const i = CIRCUIT_ORDER.indexOf(c);
  if (i >= 0) return i;
  return c.startsWith('Game Changers') ? 1 : 9;
}

/** Latest meeting of the home team with every opponent (Index.meetings, newest first). */
const homeMeetings = computed(() => {
  const s = scope.value;
  const i = index.value;
  const out = new Map<string, { date: string; map: MapId }>();
  if (i.state !== 'ready') return out;
  for (const m of i.data.meetings ?? []) {
    if (m.home !== s.home) continue;
    const cur = out.get(m.opp);
    if (!cur || cur.date < m.date) out.set(m.opp, { date: m.date, map: m.map });
  }
  return out;
});

function depthItems(team: IndexTeam, current: MapId) {
  return (Object.entries(team.maps) as [MapId, NonNullable<IndexTeam['maps'][MapId]>][])
    .filter(([m, d]) => d.era > 0 || m === current)
    .sort((a, b) => (a[0] === current ? -1 : b[0] === current ? 1 : b[1].era - a[1].era || b[1].all - a[1].all));
}

function TeamRow({ team, on, met, dupName, homeName, onPick }: {
  team: IndexTeam; on: boolean; met?: { date: string; map: MapId }; dupName: boolean; homeName: string; onPick: () => void;
}) {
  const map = scope.value.map;
  const items = depthItems(team, map);
  return (
    <button type="button" class={['team-row', on ? 'on' : ''].filter(Boolean).join(' ')} data-qa="picker-team" onClick={onPick} aria-current={on ? 'true' : undefined}>
      <span class="team-name">
        {team.name}
        {dupName && <span class="tid">#{team.id}</span>}
      </span>
      <span class="depth" aria-label="Maps in the current roster era, per map">
        {items.slice(0, 8).map(([m, d]) => (
          <span key={m} class={['depth-item', m === map ? 'cur' : '', d.era < 3 ? 'thin' : ''].filter(Boolean).join(' ')} title={`${mapName(m)}: ${d.era} maps with the current five, ${d.all} in all eras, ${d.rounds} rounds`}>
            {m} <b>{d.era}</b>
          </span>
        ))}
        {items.length > 8 && <span class="depth-item">+{items.length - 8}</span>}
      </span>
      <span class="met">{met ? `met ${homeName} ${fmtDate(met.date, { year: false })} · ${met.map}` : ''}</span>
    </button>
  );
}

export function MatchupPicker() {
  const open = pickerOpen.value;
  const [query, setQuery] = useState('');
  const idx = index.value;
  const s = scope.value;
  const close = () => { pickerOpen.value = false; setQuery(''); };
  const teams = idx.state === 'ready' ? idx.data.teams : [];
  const home = teamById(s.home);
  const opp = teamById(s.opp);
  const meetings = homeMeetings.value;

  const dupNames = useMemo(() => {
    const seen = new Map<string, number>();
    for (const t of teams) seen.set(t.name, (seen.get(t.name) ?? 0) + 1);
    return new Set([...seen].filter(([, n]) => n > 1).map(([name]) => name));
  }, [teams]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = teams.filter((t) => t.id !== s.home && (!q || t.name.toLowerCase().includes(q) || t.id === q || t.lineup.some((p) => p.name.toLowerCase().includes(q))));
    const by = new Map<string, IndexTeam[]>();
    for (const t of list) {
      const key = circuitLabel(t.circuit);
      if (!by.has(key)) by.set(key, []);
      by.get(key)!.push(t);
    }
    for (const arr of by.values()) {
      arr.sort((a, b) => {
        const ma = meetings.get(a.id)?.date ?? '';
        const mb = meetings.get(b.id)?.date ?? '';
        if (ma !== mb) return ma < mb ? 1 : -1;
        const da = a.maps[s.map]?.era ?? -1;
        const db = b.maps[s.map]?.era ?? -1;
        return db - da || a.name.localeCompare(b.name);
      });
    }
    return [...by.entries()].sort((a, b) => circuitRank(a[1][0]!.circuit) - circuitRank(b[1][0]!.circuit));
  }, [teams, query, s.home, s.map, meetings]);

  if (!open) return null;

  const pickOpp = (t: IndexTeam) => {
    const patch: Partial<Scope> = { opp: t.id };
    if (!t.maps[s.map] || (home && !home.maps[s.map])) {
      const common = MAP_IDS.filter((m) => t.maps[m] && home?.maps[m]).sort((a, b) => (t.maps[b]!.era - t.maps[a]!.era) || (t.maps[b]!.all - t.maps[a]!.all));
      const next = common[0] ?? deepestMap(t);
      if (next) patch.map = next;
    }
    setScope(patch);
    close();
  };

  const homeOptions: ChipOption<string>[] = HOME_TEAMS.filter((h) => teamById(h.id)).map((h) => ({ value: h.id, label: h.label, dot: 'var(--c9)' }));
  if (home && !homeOptions.some((o) => o.value === home.id)) homeOptions.push({ value: home.id, label: home.name, dot: 'var(--c9)' });

  const mapOptions: ChipOption<MapId>[] = MAP_IDS.filter((m) => opp?.maps[m] || home?.maps[m]).map((m) => {
    const d = opp?.maps[m];
    const both = Boolean(d && home?.maps[m]);
    return {
      value: m,
      label: mapName(m),
      count: d?.era ?? 0,
      thin: both && (d?.era ?? 0) < 3,
      disabled: !both,
      title: both ? `${opp?.name}: ${d!.era} maps with the current five (${d!.all} in all eras); ${home?.name}: ${home!.maps[m]!.all} maps` : `No ${mapName(m)} maps for ${!d ? opp?.name : home?.name}`,
    };
  });

  const featured = idx.state === 'ready' ? featuredItems(idx.data) : [];
  const first = groups[0]?.[1][0];

  return (
    <Drawer open onClose={close} side="top" cap="Matchup" title={<>Who are we preparing for?</>} width={1040} qa="picker">
      <div class="picker">
        {featured.length > 0 && (
          <section class="picker-featured" aria-labelledby="picker-featured-title" data-qa="featured">
            <div class="cap" id="picker-featured-title">Featured <span class="muted">prepared matchups, one click each</span></div>
            <div class="featured-list">
              {featured.map((f) => {
                const on = isCurrent(f, s);
                return (
                  <button
                    key={f.id} type="button" class={['featured-item', on ? 'on' : ''].filter(Boolean).join(' ')} data-qa="featured-item"
                    aria-current={on ? 'true' : undefined} onClick={() => { applyFeatured(f); close(); }}
                    title={`${f.homeName} × ${f.oppName} on ${f.mapLabel}`}
                  >
                    <span class="fi-teams">
                      <span class="dot c9" aria-hidden="true" />
                      <span class="fi-home">{f.homeName}</span>
                      <span class="fi-x" aria-hidden="true">×</span>
                      <b>{f.oppName}</b>
                      <span class="dot opp" aria-hidden="true" />
                    </span>
                    <span class="fi-map">{f.mapLabel}</span>
                    <span class="fi-hook">{f.hook}</span>
                    <span class="fi-now">{on ? 'In view' : ''}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
        <div class="picker-row">
          <span class="cap">Home</span>
          <ChipGroup label="Home team" value={s.home} options={homeOptions} onChange={(v) => setScope({ home: v })} />
        </div>
        <div class="picker-row">
          <span class="cap">Sides</span>
          <ChipGroup
            label="Sides"
            value={s.side}
            options={[
              { value: 'def', label: <>They defend · we attack</> },
              { value: 'atk', label: <>They attack · we defend</> },
            ]}
            onChange={(v) => setScope({ side: v })}
          />
        </div>
        <div class="picker-row picker-maps" data-focus={open === 'map' ? 'map' : undefined}>
          <span class="cap">Map</span>
          <ChipGroup label="Map (maps with their current five)" value={s.map} options={mapOptions} onChange={(v) => setScope({ map: v })} />
        </div>
        <div class="picker-search">
          <Glyph kind="search" size={16} />
          <input
            data-autofocus
            type="search"
            placeholder="Search opponents or players"
            aria-label="Search opponents or players"
            value={query}
            onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && first) pickOpp(first); }}
          />
          <span class="note">{opp ? <>Now: <b class="em">{opp.name}</b></> : null}</span>
        </div>
        <div class="picker-list">
          {groups.length === 0 && <div class="note">No team matches “{query}”.</div>}
          {groups.map(([label, list]) => (
            <div class="picker-group" key={label}>
              <div class="cap">{label} <span class="muted">{list.length} teams · maps with the current five per map{meetings.size ? ` · faced ${home?.name} first` : ''}</span></div>
              {list.map((t) => (
                <TeamRow key={t.id} team={t} on={t.id === s.opp} met={meetings.get(t.id)} dupName={dupNames.has(t.name)} homeName={home?.name ?? ''} onPick={() => pickOpp(t)} />
              ))}
            </div>
          ))}
        </div>
        <div class="note">Depth badges count maps with the opponent's current five (≥ 4 of 5) on each map; <Tag kind="thin">hatched</Tag> under 3 maps.</div>
      </div>
    </Drawer>
  );
}
