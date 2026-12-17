// Generated sentences (src/shared/calls/rich.ts) with their figures in bold.
import type { Rich } from '../../../shared/calls/rich.ts';

export function RichText({ value }: { value: Rich }) {
  return <>{value.map((r, i) => (typeof r === 'string' ? r : <b key={i} class="fig">{r.em}</b>))}</>;
}
