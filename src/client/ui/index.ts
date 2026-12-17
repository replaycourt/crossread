// Shared UI kit (owner D). Import from here: `import { Panel, StatTile, BarRow } from '../../ui/index.ts';`
// API note: src/client/ui/README.md. Live sheet of every component: #/kit.
export { Panel, Cap, SectionHead, KV, type PanelProps } from './Panel.tsx';
export { Chip, ChipGroup, type ChipProps, type ChipOption } from './Chip.tsx';
export { Tag, ThinTag, type TagKind } from './Tag.tsx';
export { Glyph, type GlyphKind, type GlyphProps } from './Glyph.tsx';
export { NN, Ci, StatTile, NNPair, type StatTileProps } from './Stats.tsx';
export { LeagueTag, TrackTag, type LeagueMark, type TrackMarkView } from './Marks.tsx';
export { IntervalBar, BarRow, BandScale, type Tone, type IntervalBarProps, type BarRowProps, type BandScaleProps } from './Bars.tsx';
export { DataTable, Result, VodTime, type Column, type DataTableProps } from './Table.tsx';
export { tooltip, Tip, TipBody, TooltipLayer } from './Tooltip.tsx';
export { HatchDefs, HATCH_ID, HATCH_ID_STRONG, canvasHatch } from './Hatch.tsx';
export { Drawer, drawerOpen, closeTopDrawer, type DrawerProps } from './Drawer.tsx';
export { Switch, type SwitchProps } from './Switch.tsx';
export { Skeleton, SkeletonLines, EmptyState, Commands } from './States.tsx';
export { evidenceLevel, overlaps, type EvidenceLevel, type Evidence } from './evidence.ts';
export * from './format.ts';
export { COLOR, PLAYER_COLORS, PLAYER_OTHER, FONT, alpha } from './tokens.ts';
