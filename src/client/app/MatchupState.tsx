// What a screen shows while its matchup is not ready (SPEC §2.7): a skeleton in the final layout, "no data" with the
// nearest useful alternative, or the hosted-scope notice with the two local-mode commands.
import type { ComponentChildren } from 'preact';
import { Commands, EmptyState, mapName } from '../ui/index.ts';
import type { MatchupLoad } from './matchup.ts';
import { openPicker } from './MatchupPicker.tsx';
import { scopeDefaults, setScope } from './store.ts';

export const LOCAL_COMMANDS = [
  'git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter ../stl-hackathon-2026-grid-starter',
  'npm ci && npm run prep -- --data ../stl-hackathon-2026-grid-starter --scope all && npm run dev',
];

export function MatchupState({ load, skeleton }: { load: Exclude<MatchupLoad, { state: 'ready' }>; skeleton?: ComponentChildren }) {
  const back = () => setScope({ ...scopeDefaults.value });
  switch (load.state) {
    case 'loading':
      return <>{skeleton ?? <DefaultSkeleton />}</>;
    case 'unknown-team':
      return (
        <EmptyState title="This team is not in the data" actions={<><button type="button" class="btn" onClick={() => openPicker('opp')}>Choose an opponent</button><button type="button" class="btn ghost" onClick={back}>Featured matchup</button></>}>
          Team id {load.teamId} is not in this build. In the hosted demo only the Cloud9 scope (Game Changers NA, VCT Americas
          2025, Masters Toronto) is included.
        </EmptyState>
      );
    case 'no-maps':
      return (
        <EmptyState
          title={`${load.team.name} have no ${mapName(load.map)} maps in the data`}
          actions={
            <>
              {load.nearest && <button type="button" class="btn primary" onClick={() => setScope({ map: load.nearest! })}>Open {mapName(load.nearest)} ({load.team.maps[load.nearest]?.era ?? 0} maps with the current five)</button>}
              <button type="button" class="btn" onClick={() => openPicker('opp')}>Choose another matchup</button>
            </>
          }
        >
          Nothing on this map to read from, so nothing is shown rather than a guess.
        </EmptyState>
      );
    case 'out-of-scope':
      return (
        <EmptyState title={`${load.team ? load.team.name : 'This team'} is outside the hosted scope; run locally`} actions={<button type="button" class="btn ghost" onClick={back}>Featured matchup</button>}>
          <p>The hosted demo carries the Cloud9 scope only. Local mode builds every team of the 857 series from your own clone of the starter repository:</p>
          <Commands lines={LOCAL_COMMANDS} />
        </EmptyState>
      );
    case 'missing':
      return <EmptyState title="Data file not found">The file {load.path} is not in this build. Run <code>npm run prep</code> first.</EmptyState>;
    case 'error':
      return <EmptyState title="Could not load the data">{load.path}: {load.message}</EmptyState>;
  }
}

/** Generic three-column skeleton (rail · main · side), the Board's proportions. */
export function DefaultSkeleton() {
  return (
    <div class="skeleton-layout" aria-busy="true" aria-label="Loading">
      <div class="panel"><span class="skeleton" style={{ height: '100%', borderRadius: '10px', display: 'block', opacity: 0.5 }} /></div>
      <div class="panel"><span class="skeleton" style={{ height: '100%', borderRadius: '10px', display: 'block', opacity: 0.35 }} /></div>
      <div class="panel"><span class="skeleton" style={{ height: '100%', borderRadius: '10px', display: 'block', opacity: 0.5 }} /></div>
    </div>
  );
}
