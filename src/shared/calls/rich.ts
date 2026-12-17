// Generated sentences as runs of plain text and emphasised figures, so screens can bold the numbers ("14 of 17")
// without parsing text. No free prose: every run comes from a template in this folder (SPEC §5.2).

export type Run = string | { em: string };
export type Rich = Run[];

export function plain(rich: Rich): string {
  return rich.map((r) => (typeof r === 'string' ? r : r.em)).join('');
}

/** Tagged template: `rich\`won ${em('14 of 17')} rounds\`` keeps em runs, stringifies everything else. */
export function rich(strings: TemplateStringsArray, ...values: (Run | number | Rich)[]): Rich {
  const out: Rich = [];
  const push = (r: Run) => {
    if (typeof r === 'string') {
      if (!r) return;
      const last = out.at(-1);
      if (typeof last === 'string') out[out.length - 1] = last + r;
      else out.push(r);
    } else out.push(r);
  };
  strings.forEach((s, i) => {
    push(s);
    if (i < values.length) {
      const v = values[i]!;
      if (Array.isArray(v)) v.forEach(push);
      else push(typeof v === 'number' ? String(v) : v);
    }
  });
  return out;
}

export function em(text: string | number): Run {
  return { em: String(text) };
}
