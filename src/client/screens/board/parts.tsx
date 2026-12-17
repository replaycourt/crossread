// Board pieces for other screens (D's Brief renders them at print size): the map with their setups and our first
// contact, and the collision clock, from a ready matchup and a window. Same derivation as the Board (derive.ts).
import { useMemo } from 'preact/hooks';
import type { Matchup } from '../../app/matchup.ts';
import type { ClockWindow } from '../../app/route.ts';
import { MapView } from '../../map/MapView.tsx';
import { mapName } from '../../ui/format.ts';
import { CollisionClock } from './CollisionClock.tsx';
import { buildScene, deriveBase, deriveWindow, DEFAULT_LAYERS, type Layers } from './derive.ts';
import { boardExtras } from './extras.ts';

export interface BoardPartProps {
  matchup: Matchup;
  window: ClockWindow;
  width: number;
  height: number;
  print?: boolean;
  layers?: Layers;
}

/** The Board's map as a still (print) or interactive view of fixed size. */
export function BoardMap({ matchup, window, width, height, print, layers }: BoardPartProps) {
  const extras = boardExtras(matchup);
  const base = useMemo(() => deriveBase(matchup, extras), [matchup, extras.baselines, extras.featured]);
  const util = useMemo(() => deriveWindow(base, window), [base, window.from, window.to]);
  const scene = useMemo(() => buildScene(base, util, window, layers ?? DEFAULT_LAYERS), [base, util, layers]);
  return (
    <MapView
      geo={matchup.geometry}
      scene={scene}
      width={width}
      height={height}
      {...(print ? { print: true } : {})}
      label={`${mapName(matchup.scope.map)}: ${util.setups.length} numbered setups of ${matchup.opp.team.name} and ${base.ourContacts.length} first contacts of ${matchup.home.team.name}.`}
    />
  );
}

/** The collision clock (per site: our first contacts against their opening kills). */
export function BoardCollisionClock({ matchup, width }: { matchup: Matchup; width?: number }) {
  const base = useMemo(() => deriveBase(matchup), [matchup]);
  return <CollisionClock rows={base.rows} hot={base.collision?.region} ourLabel="you" theirLabel="they" {...(width ? { width } : {})} />;
}
