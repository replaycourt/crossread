// The Operator card's profile (M17): when the main holder duels with it, from which angles, and on which buys the team
// has one. Each bar's full width is the holder's rounds with the Operator, so the three windows compare at a glance.
import type { OperatorProfile } from '../../../shared/metrics/operator.ts';
import { agentLabel } from '../../../shared/calls/text.ts';
import { NN } from '../../ui/index.ts';

const pct = (n: number, N: number) => `${N ? (n / N) * 100 : 0}%`;

export function OperatorProfileView({ p }: { p: OperatorProfile }) {
  const a = p.angles;
  const agents = p.agents.map(agentLabel).join(', ');
  return (
    <section class="op-prof" aria-label={`When and where ${p.player} duels with the Operator`} data-qa="operator-profile">
      <p class="op-lead">
        <b>{p.player}</b>{agents && ` (${agents})`} {a
          ? <>duels from <b class="op-fwd">forward angles</b> in <b>{a.forward} of {a.placed}</b>{a.topForward && <>, most at <b>{a.topForward.zone}</b> ({a.topForward.n})</>}.</>
          : <>duels with it in <b>{p.rounds - p.noDuel} of {p.rounds}</b> rounds.</>}
      </p>
      {p.windows.map((w) => {
        const rest = w.n - w.forward - w.back;
        const text = `${w.label}: first duel in ${w.n} of ${p.rounds} Operator rounds${a ? `, ${w.forward} forward, ${w.back} on the site or behind${rest ? `, ${rest} without a position` : ''}` : ''}`;
        return (
          <div class="op-row" key={w.id} data-qa="operator-window" title={text}>
            <span class="op-k">{w.label}</span>
            <span class="op-bar" role="img" aria-label={text}>
              <i class="fwd" style={{ width: pct(w.forward, p.rounds) }} />
              <i class="back" style={{ width: pct(w.back, p.rounds) }} />
              <i class="rest" style={{ width: pct(rest, p.rounds) }} />
            </span>
            <NN n={w.n} N={p.rounds} class="bar-nn" />
          </div>
        );
      })}
      <p class="op-foot">
        {a && <><span class="op-key"><i class="fwd" />forward</span><span class="op-key"><i class="back" />site or behind</span></>}
        <span title="Rounds in which the holder neither killed with the Operator nor died">no duel {p.noDuel}</span>
      </p>
      <p class="op-buys" data-qa="operator-buys">
        <span class="op-buys-k">Team has one on</span>
        {p.buys.map((b) => <span key={b.id}>{b.label} <NN n={b.n} N={b.N} /></span>)}
      </p>
    </section>
  );
}
