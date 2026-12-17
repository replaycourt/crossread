// Minimal .gitignore matcher for the leak guard (owner: E): which files of the build folder would land in a commit.
// Follows git (dir.c, wildmatch.c with WM_PATHNAME): comments, blank lines, negation (!), trailing-slash directory
// patterns, anchored patterns (leading or inner slash), `*`, `?`, bracket expressions (ranges, `!`/`^`, POSIX classes,
// escapes; never a slash), `**` as a whole segment only, backslash escapes, trailing spaces trimmed unless escaped, a
// byte-order mark. Nested .gitignore files apply below their folder, as in git. Not read: .git/info/exclude and the
// global excludes file (they only ever ignore more, so the guard scans more). Case-sensitive, as git on Linux (CI).
// No git process is needed (the build folder is not a repository until publication). Checked against
// `git check-ignore` in leak-guard.test.ts (Air review A2, F9).

export interface IgnoreRule {
  /** Folder of the .gitignore, relative to the scan root, '' for the root, no trailing slash. */
  base: string;
  negate: boolean;
  dirOnly: boolean;
  regex: RegExp;
}

const escapeRegex = (ch: string) => ch.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const escapeClass = (ch: string) => (/[\\\]\[^-]/.test(ch) ? `\\${ch}` : ch);

/** `[:name:]` inside a bracket expression, as JavaScript class contents (ASCII, as git's ctype). */
const POSIX_CLASSES: Readonly<Record<string, string>> = {
  alnum: 'A-Za-z0-9', alpha: 'A-Za-z', blank: ' \\t', cntrl: '\\x00-\\x1f\\x7f', digit: '0-9', graph: '\\x21-\\x7e',
  lower: 'a-z', print: '\\x20-\\x7e', punct: '!-\\/:-@\\[-`{-~', space: ' \\t\\n\\r\\f\\v', upper: 'A-Z', xdigit: '0-9A-Fa-f',
};

/**
 * The bracket expression that starts at glob[start] ('['), as wildmatch reads it: a ']' right after '[' or '[!' is a
 * literal, '\' escapes, a reversed range matches nothing, and the class never matches '/'. Returns null when it is
 * unclosed or names an unknown POSIX class: git then never matches the whole pattern.
 */
function bracket(glob: string, start: number): { re: string; end: number } | null {
  let i = start + 1;
  const negated = glob[i] === '!' || glob[i] === '^';
  if (negated) i++;
  const items: string[] = [];
  let prev: string | null = null;
  for (let first = true; ; first = false) {
    if (i >= glob.length) return null;
    let c = glob[i]!;
    if (c === ']' && !first) break;
    if (c === '\\') {
      if (++i >= glob.length) return null;
      c = glob[i]!;
      items.push(escapeClass(c));
      prev = c;
      i++;
    } else if (c === '-' && prev !== null && i + 1 < glob.length && glob[i + 1] !== ']') {
      let hi = glob[i + 1]!;
      i += 2;
      if (hi === '\\') {
        if (i >= glob.length) return null;
        hi = glob[i++]!;
      }
      items.pop();
      if (prev <= hi) items.push(`${escapeClass(prev)}-${escapeClass(hi)}`);
      prev = null;
    } else if (c === '[' && glob[i + 1] === ':') {
      const close = glob.indexOf(']', i + 2);
      if (close < 0) return null;
      if (close < i + 3 || glob[close - 1] !== ':') {
        // no ":]" before the next ']': the '[' is a plain character
        items.push('\\[');
        prev = '[';
        i++;
        continue;
      }
      const cls = POSIX_CLASSES[glob.slice(i + 2, close - 1)];
      if (cls === undefined) return null;
      items.push(cls);
      prev = null;
      i = close + 1;
    } else {
      items.push(escapeClass(c));
      prev = c;
      i++;
    }
  }
  const body = items.join('');
  if (negated) return { re: `[^/${body}]`, end: i };
  return { re: body ? `(?!/)[${body}]` : '(?!)', end: i };
}

/** Regex source of one pattern (without anchors), or null when git would never match it. */
function globToRegex(glob: string): string | null {
  let out = '';
  for (let i = 0; i < glob.length;) {
    const c = glob[i]!;
    if (c === '*') {
      let j = i;
      while (glob[j] === '*') j++;
      // `**` counts only as a whole segment: `**/` = zero or more folders, a trailing `/**` or a lone `**` = anything;
      // elsewhere (`a**b`, `s/**t`) it is a plain `*` and never crosses a slash
      if (j - i >= 2 && (i === 0 || glob[i - 1] === '/') && (j === glob.length || glob[j] === '/')) {
        if (j < glob.length) { out += '(?:.*/)?'; j++; } else out += '.*';
      } else out += '[^/]*';
      i = j;
    } else if (c === '?') {
      out += '[^/]';
      i++;
    } else if (c === '[') {
      const b = bracket(glob, i);
      if (!b) return null;
      out += b.re;
      i = b.end + 1;
    } else if (c === '\\') {
      // a trailing backslash never matches in git
      if (i + 1 >= glob.length) return null;
      out += escapeRegex(glob[i + 1]!);
      i += 2;
    } else {
      out += escapeRegex(c);
      i++;
    }
  }
  return out;
}

/** git's trim_trailing_spaces: drops trailing spaces (not tabs) unless the first of them is escaped. */
function trimTrailingSpaces(line: string): string {
  let lastSpace = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === ' ') {
      if (lastSpace < 0) lastSpace = i;
    } else {
      if (c === '\\' && ++i >= line.length) return line;
      lastSpace = -1;
    }
  }
  return lastSpace < 0 ? line : line.slice(0, lastSpace);
}

/** Parses one .gitignore text; `base` is its folder relative to the scan root ('' = root). */
export function parseGitignore(text: string, base = ''): IgnoreRule[] {
  const rules: IgnoreRule[] = [];
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (raw.startsWith('#')) continue;
    let line = trimTrailingSpaces(raw);
    if (line === '') continue;
    let negate = false;
    if (line.startsWith('!')) { negate = true; line = line.slice(1); }
    let dirOnly = false;
    if (line.endsWith('/')) { dirOnly = true; line = line.slice(0, -1); }
    const anchored = line.includes('/');
    if (line.startsWith('/')) line = line.slice(1);
    if (line === '') continue;
    const body = globToRegex(line);
    if (body === null) continue;
    // anchored: matches the path relative to base; otherwise: the last segment at any depth
    const regex = new RegExp(anchored ? `^${body}$` : `^(?:.*/)?${body}$`);
    rules.push({ base, negate, dirOnly, regex });
  }
  return rules;
}

/**
 * Whether `rel` (relative to the scan root, '/' separators) is ignored by `rules`. `isDir` tells whether rel is a
 * folder. Like git, the last matching rule wins; callers stop descending into ignored folders, so a file inside an
 * ignored folder is never re-included by a negation.
 */
export function isIgnored(rules: readonly IgnoreRule[], rel: string, isDir: boolean): boolean {
  let ignored = false;
  for (const rule of rules) {
    if (rule.dirOnly && !isDir) continue;
    let path = rel;
    if (rule.base !== '') {
      if (!rel.startsWith(rule.base + '/')) continue;
      path = rel.slice(rule.base.length + 1);
    }
    if (rule.regex.test(path)) ignored = !rule.negate;
  }
  return ignored;
}
