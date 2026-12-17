// Top bar (mockups): CROSSREAD mark, the matchup line (opens the picker), map chip, mode chip, the four tabs and the
// "?" that opens "How to read this board" (Help.tsx).
import { Chip, Glyph, fmtDate, mapName, sideWord, otherSide } from '../ui/index.ts';
import { index, shard, teamById } from './data.ts';
import { helpOpen, toggleHelp } from './Help.tsx';
import { matchup } from './matchup.ts';
import { openPicker, pickerOpen } from './MatchupPicker.tsx';
import { TABS } from './route.ts';
import { linkTo, scope, screen, useParam } from './store.ts';

/** The CROSSREAD mark: two crossing reads, ours (blue) and theirs (orange). Our own drawing, no third-party logo. */
export function Logo({ size = 40, class: cls }: { size?: number; class?: string }) {
  return (
    <svg class={cls} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <path d="M5 33 Q20 2 35 7" fill="none" stroke="#3987e5" stroke-width="4.5" stroke-linecap="round" />
      <path d="M5 7 Q20 38 35 33" fill="none" stroke="#d95926" stroke-width="4.5" stroke-linecap="round" />
      <circle cx="20" cy="20" r="3.2" fill="#eef2f6" />
    </svg>
  );
}

/** "Rematch prep", "First meeting" or "Backtest · 20 Jul 2026" (on the Backtest tab, the target's date). */
function useMode(): { text: string; short: string; backtest: boolean } {
  const s = scope.value;
  const scr = screen.value;
  const target = useParam('target');
  if (scr === 'backtest') {
    const i = index.value;
    const key = target || (i.state === 'ready' ? i.data.featured.find((f) => f.home === s.home && f.opp === s.opp && f.map === s.map)?.backtest : undefined);
    if (key) {
      const h = shard(s.home, s.map);
      const g = h.state === 'ready' ? h.data.games.find((x) => x.key === key) : undefined;
      return { text: g ? `Backtest · ${fmtDate(g.date)}` : 'Backtest', short: g ? `Backtest ${fmtDate(g.date, { year: false })}` : 'Backtest', backtest: true };
    }
    return { text: 'Backtest', short: 'Backtest', backtest: true };
  }
  const m = matchup.value;
  const rematch = m.state !== 'ready' || m.data.opp.meetings.length > 0;
  return rematch ? { text: 'Rematch prep', short: 'Rematch', backtest: false } : { text: 'First meeting', short: 'First', backtest: false };
}

export function TopBar() {
  const s = scope.value;
  const home = teamById(s.home);
  const opp = teamById(s.opp);
  const cur = screen.value;
  const mode = useMode();
  const ourSide = otherSide(s.side);
  const label = `${home?.name ?? 'Home'} ${sideWord(ourSide)} against ${opp?.name ?? 'opponent'} ${sideWord(s.side)} on ${mapName(s.map)}. Change matchup.`;
  return (
    <header class="topbar" data-qa="topbar">
      <a class="brand" href={linkTo('board')} aria-label="CROSSREAD, Board">
        <Logo class="brand-logo" />
        <div class="brand-text">
          <div class="wm">CROSSREAD</div>
          <div class="tagline">Matchup scouting: their defaults against your habits</div>
        </div>
      </a>
      <div class="matchline">
        <button type="button" class="match" data-qa="matchup" onClick={() => openPicker('opp')} aria-haspopup="dialog" aria-expanded={pickerOpen.value !== false} aria-label={label} title="Change matchup">
          <span class="dot lg c9" aria-hidden="true" />
          <b>{home?.name ?? '…'}</b>
          <span class="side"><span class="long">{sideWord(ourSide)}</span><span class="short">{ourSide}</span></span>
          <span class="x" aria-hidden="true">×</span>
          <span class="side"><span class="long">{sideWord(s.side)}</span><span class="short">{s.side}</span></span>
          <b>{opp?.name ?? '…'}</b>
          <span class="dot lg opp" aria-hidden="true" />
          <Glyph kind="chevron" size={14} class="chev" />
        </button>
        <Chip value={mapName(s.map)} onClick={() => openPicker('map')} title="Change map" aria-haspopup="dialog" qa="map-chip" />
        <Chip class={['mode', mode.backtest ? 'backtest' : ''].filter(Boolean).join(' ')} qa="mode-chip" title={mode.text}>
          <span class="long">{mode.text}</span><span class="short">{mode.short}</span>
        </Chip>
      </div>
      <div class="topbar-end">
        <nav class="tabs" aria-label="Screens">
          {TABS.map((tab, i) => {
            const on = tab.id === cur;
            return (
              <a key={tab.id} href={linkTo(tab.id)} class={on ? 'tab on' : 'tab'} aria-current={on ? 'page' : undefined} aria-keyshortcuts={String(i + 1)} title={`${tab.label} (${i + 1})`}>
                {tab.label}
              </a>
            );
          })}
        </nav>
        <button
          type="button" class="icon-btn help-btn" data-qa="help-button" onClick={toggleHelp}
          aria-label="How to read this board" title="How to read this board (?)" aria-haspopup="dialog" aria-expanded={helpOpen.value} aria-keyshortcuts="?"
        >
          <Glyph kind="help" size={18} />
        </button>
      </div>
    </header>
  );
}
