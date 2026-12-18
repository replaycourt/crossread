// The calibration figure (SPEC §7.3): for each band level, the share of the corpus forecasts whose outcome fell
// inside it (randomised PIT coverage, so discreteness does not flatter the model). On the diagonal = calibrated;
// below = bands too narrow. Compact on the Backtest screen; D's Method page can render it larger.
// The curve's 80 % point is not the "x % landed inside their 80 % band" of the text next to it: that one counts the
// forecasts whose count fell inside its discrete band (which carries a little more than 80 %); the curve counts a count
// on the band's edge only with the probability the edge carries. The label names both, so a reader never sees two
// different numbers for "80 %" without the reason.
import type { CalibrationSummary } from '../../../shared/backtest/calibration.ts';
import './calibration.css';

export function CalibrationFigure({ summary, width = 230, height = 136 }: { summary: CalibrationSummary; width?: number; height?: number }) {
  const pad = { l: 30, r: 10, t: 10, b: 24 };
  const w = width - pad.l - pad.r;
  const h = height - pad.t - pad.b;
  const x = (v: number) => pad.l + v * w;
  const y = (v: number) => pad.t + (1 - v) * h;
  const pts = summary.coverage.map((c) => [x(c.level), y(c.observed)] as const);
  const at80 = summary.coverage.find((c) => Math.abs(c.level - 0.8) < 1e-9);
  const pct1 = (v: number) => `${Math.round(v * 1000) / 10}%`;
  const label = `Calibration curve: randomised coverage at each band level, ${at80 ? pct1(at80.observed) : '–'} at the 80% level over ${summary.forecasts.toLocaleString('en-US')} forecasts; `
    + `the dashed diagonal is perfect calibration. Counted without randomising, ${pct1(summary.share80)} of the forecasts (${summary.inside80.toLocaleString('en-US')}) landed inside their discrete 80% band, `
    + `which carries ${pct1(summary.expected80)} of the probability on average.`;
  return (
    <svg class="calib" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <title>{label}</title>
      {[0, 0.5, 1].map((v) => (
        <g key={v}>
          <line x1={x(0)} x2={x(1)} y1={y(v)} y2={y(v)} stroke="var(--line)" />
          <text x={pad.l - 6} y={y(v) + 4} text-anchor="end" class="calib-t">{Math.round(v * 100)}</text>
          <text x={x(v)} y={height - 8} text-anchor="middle" class="calib-t">{Math.round(v * 100)}</text>
        </g>
      ))}
      <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="var(--ink-4)" stroke-dasharray="3 4" />
      <rect x={x(0.75)} y={y(0.85)} width={x(0.85) - x(0.75)} height={y(0.75) - y(0.85)} fill="rgba(59,184,98,.10)" stroke="rgba(59,184,98,.35)" />
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--c9)" stroke-width="2" />
      {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={i === 7 ? 4 : 2.6} fill={i === 7 ? 'var(--c9)' : 'var(--panel)'} stroke="var(--c9)" stroke-width="1.5" />)}
      <text x={x(0.02)} y={pad.t + 9} class="calib-t">inside, %</text>
      <text x={x(1)} y={height - 8} text-anchor="end" dy="-12" class="calib-t">band level, %</text>
    </svg>
  );
}
