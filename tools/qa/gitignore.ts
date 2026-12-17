// Minimal .gitignore matcher for the leak guard (owner: E): which files of the build folder would land in a commit.
// Supports what our ignore files use: comments, blank lines, negation (!), trailing-slash directory patterns,
// anchored patterns (leading or inner slash), `*`, `?`, `[...]` and `**`. Nested .gitignore files apply below their
// folder, as in git. No git process is needed (the build folder is not a repository until publication).

export interface IgnoreRule {
  /** Folder of the .gitignore, relative to the scan root, '' for the root, no trailing slash. */
  base: string;
  negate: boolean;
  dirOnly: boolean;
  regex: RegExp;
}

function globToRegex(glob: string): string {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === '*') {
      if (glob[i + 1] === '*') {
        // `**/` = zero or more folders, `/**` = everything below, lone `**` = anything
        if (glob[i + 2] === '/') { out += '(?:.*/)?'; i += 2; } else { out += '.*'; i += 1; }
      } else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else if (c === '[') {
      const end = glob.indexOf(']', i + 1);
      if (end < 0) out += '\\[';
      else { out += `[${glob.slice(i + 1, end).replace(/^!/, '^').replace(/\\/g, '\\\\')}]`; i = end; }
    } else if (c === '\\' && i + 1 < glob.length) { out += glob[i + 1]!.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'); i += 1; }
    else out += c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  }
  return out;
}

/** Parses one .gitignore text; `base` is its folder relative to the scan root ('' = root). */
export function parseGitignore(text: string, base = ''): IgnoreRule[] {
  const rules: IgnoreRule[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.replace(/(?<!\\)\s+$/, '');
    if (line === '' || line.startsWith('#')) continue;
    let negate = false;
    if (line.startsWith('!')) { negate = true; line = line.slice(1); }
    if (line.startsWith('\\#') || line.startsWith('\\!')) line = line.slice(1);
    let dirOnly = false;
    if (line.endsWith('/')) { dirOnly = true; line = line.slice(0, -1); }
    const anchored = line.includes('/');
    if (line.startsWith('/')) line = line.slice(1);
    if (line === '') continue;
    const body = globToRegex(line);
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
