// Minimal RFC 4180 CSV reader: quoted fields, doubled quotes, commas and newlines inside quotes, CRLF or LF.
// The starter's `meta/*.csv` and `val/series.csv` are small (a few MB), so whole-file parsing is fine.

export type CsvRow = Record<string, string>;

export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (c !== '\r') field += c;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Rows as objects keyed by the header. Rows with a different field count are returned in `bad`. */
export function parseCsv(text: string): { rows: CsvRow[]; bad: number } {
  const [header, ...body] = parseCsvRows(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  if (!header) return { rows: [], bad: 0 };
  const rows: CsvRow[] = [];
  let bad = 0;
  for (const r of body) {
    if (r.length === 1 && r[0] === '') continue;
    if (r.length !== header.length) {
      bad++;
      continue;
    }
    const o: CsvRow = {};
    header.forEach((key, i) => {
      o[key] = r[i] ?? '';
    });
    rows.push(o);
  }
  return { rows, bad };
}

/** Field value or throws: a missing column means the starter's schema changed, which must stop the pipeline. */
export function field(row: CsvRow, key: string): string {
  const v = row[key];
  if (v === undefined) throw new Error(`CSV column "${key}" missing`);
  return v;
}
