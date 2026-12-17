// Loading skeletons in the final layout, empty states and the hosted-scope notice (SPEC §2.7).
import type { ComponentChildren } from 'preact';

/** Shimmering placeholder block. */
export function Skeleton({ w = '100%', h = 14, r = 6, class: cls }: { w?: number | string; h?: number | string; r?: number; class?: string }) {
  const size = (v: number | string) => (typeof v === 'number' ? `${v}px` : v);
  return <span class={['skeleton', cls ?? ''].filter(Boolean).join(' ')} style={{ width: size(w), height: size(h), borderRadius: `${r}px` }} aria-hidden="true" />;
}

/** A few text-line skeletons. */
export function SkeletonLines({ lines = 3, last = '60%' }: { lines?: number; last?: string }) {
  return (
    <div class="skeleton-lines" aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => <Skeleton key={i} w={i === lines - 1 ? last : '100%'} h={12} />)}
    </div>
  );
}

/** "No data" panel: what is missing, why, and the nearest useful alternative as actions. */
export function EmptyState({ title, children, actions, compact }: { title: ComponentChildren; children?: ComponentChildren; actions?: ComponentChildren; compact?: boolean }) {
  return (
    <div class={['empty-state', compact ? 'compact' : ''].filter(Boolean).join(' ')} role="status">
      <div class="empty-mark" aria-hidden="true">
        <svg width="44" height="44" viewBox="0 0 44 44"><path d="M8 34 Q22 6 36 10" fill="none" stroke="var(--line-3)" stroke-width="3.5" stroke-linecap="round" /><path d="M8 10 Q22 38 36 34" fill="none" stroke="var(--line-3)" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="2 6" /></svg>
      </div>
      <div class="empty-title">{title}</div>
      {children && <div class="empty-body">{children}</div>}
      {actions && <div class="empty-actions">{actions}</div>}
    </div>
  );
}

/** Command lines to copy (the local-mode instructions). */
export function Commands({ lines }: { lines: string[] }) {
  return (
    <pre class="commands"><code>{lines.join('\n')}</code></pre>
  );
}
