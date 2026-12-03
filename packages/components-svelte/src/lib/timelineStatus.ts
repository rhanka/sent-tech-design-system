/** What the owner did with this component at that moment. */
export type TimelineStatus = 'validated' | 'rejected' | 'rule' | 'partial';

/** A status plus the two non-events: no mark (`none`) and no explicit link. */
export type TimelineMarkStatus = TimelineStatus | 'none';

export type TimelineLocale = 'fr' | 'en';

export type TimelineBadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

export interface TimelineMoment {
  /** Stable identifier; the in-page anchor. */
  id: string;
  /** Printed moment number, used for the badge and the aria labels. */
  number: number;
  /** ISO date (`2026-10-16`). */
  date: string;
  /** Optional explicit month label; derived from `date` when absent. */
  month?: string;
  /** One-line label (cell title, card caption, axis text). */
  label: string;
  /** Optional secondary text; used as the mark's accessible description. */
  description?: string;
  thumbnail?: string;
  thumbnailAlt?: string;
}

export interface TimelineLane {
  id: string;
  name: string;
  thumbnail?: string;
  thumbnailAlt?: string;
  badge?: { tone: TimelineBadgeTone; label: string };
  validated?: string;
  href?: string;
}

export interface TimelineEntry {
  lane: string;
  moment: string;
  status?: TimelineMarkStatus;
  caption?: string;
  thumbnail?: string;
  thumbnailAlt?: string;
  href?: string;
}

export interface TimelineMonthGroup {
  key: string;
  label: string;
  start: number;
  span: number;
}

const MONTHS: Record<TimelineLocale, string[]> = {
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

function parseIso(date: string): { year: string; month: number; day: string } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return null;
  const month = Number(match[2]) - 1;
  return month >= 0 && month < 12 ? { year: match[1], month, day: match[3] } : null;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Anchor of a moment; the default target of a mark. */
export function momentAnchor(momentId: string): string {
  return `#${encodeURIComponent(momentId)}`;
}

/** Formats a date (`16 octobre` / `October 16`), returning it unchanged when unparsable. */
export function formatTimelineDate(date: string, locale: TimelineLocale = 'fr'): string {
  const parsed = parseIso(date);
  if (!parsed) return date;
  const month = MONTHS[locale][parsed.month] ?? '';
  const day = String(Number(parsed.day));
  return locale === 'fr' ? `${day} ${month}` : `${month} ${day}`;
}

export function timelineMomentMonth(moment: TimelineMoment, locale: TimelineLocale = 'fr'): string {
  if (moment.month) return moment.month;
  const parsed = parseIso(moment.date);
  if (!parsed) return '';
  return capitalize(MONTHS[locale][parsed.month] ?? '');
}

export function timelineMomentMonthKey(moment: TimelineMoment): string {
  const parsed = parseIso(moment.date);
  if (!parsed) return moment.month ?? '';
  return `${parsed.year}-${String(parsed.month + 1).padStart(2, '0')}`;
}

/** Groups CONSECUTIVE months into header bands; the chronology is never reordered. */
export function timelineMonthGroups(
  moments: readonly TimelineMoment[],
  locale: TimelineLocale = 'fr',
): TimelineMonthGroup[] {
  const groups: TimelineMonthGroup[] = [];
  moments.forEach((moment, index) => {
    const key = timelineMomentMonthKey(moment);
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.span += 1;
      return;
    }
    groups.push({ key: key || `moment-${index}`, label: timelineMomentMonth(moment, locale), start: index, span: 1 });
  });
  return groups;
}

/** The five statuses and their printed marks. */
export const TIMELINE_MARKS: Readonly<Record<TimelineMarkStatus, string>> = {
  validated: '✓',
  rejected: '✕',
  rule: '•',
  partial: '±',
  none: '·',
};

export function formatTimelineMark(status: TimelineMarkStatus | undefined): string {
  return TIMELINE_MARKS[status ?? 'none'];
}

export function timelineStatusValue(status: TimelineMarkStatus | undefined): TimelineMarkStatus {
  return status ?? 'none';
}

/** Spoken status names, one per locale. */
export const TIMELINE_STATUS_LABELS: Readonly<Record<TimelineLocale, Record<TimelineMarkStatus, string>>> = {
  fr: {
    validated: 'Validé',
    rejected: 'Rejeté',
    rule: 'Règle posée',
    partial: 'Validé en partie',
    none: 'Aucun statut',
  },
  en: {
    validated: 'Validated',
    rejected: 'Rejected',
    rule: 'Rule stated',
    partial: 'Partly validated',
    none: 'No status',
  },
};

/** Index of lane/moment entries; a duplicated pair keeps its first declaration. */
export function indexTimelineEntries(
  entries: readonly TimelineEntry[] | undefined,
): Map<string, Map<string, TimelineEntry>> {
  const index = new Map<string, Map<string, TimelineEntry>>();
  for (const entry of entries ?? []) {
    if (!entry || typeof entry.lane !== 'string' || typeof entry.moment !== 'string') continue;
    let row = index.get(entry.lane);
    if (!row) {
      row = new Map<string, TimelineEntry>();
      index.set(entry.lane, row);
    }
    if (!row.has(entry.moment)) row.set(entry.moment, entry);
  }
  return index;
}

export function timelineEntryAt(
  index: Map<string, Map<string, TimelineEntry>>,
  laneId: string,
  momentId: string,
): TimelineEntry | undefined {
  return index.get(laneId)?.get(momentId);
}

/** Accessible name of one matrix cell. */
function timelineCellLabel(lane: TimelineLane, moment: TimelineMoment, locale: TimelineLocale): string {
  return `Moment ${moment.number}, ${formatTimelineDate(moment.date, locale)} · ${lane.name}`;
}

/** Accessible description of one matrix cell (status and labels, never colour alone). */
/** Longest moment gaps a swimlane draws as an explicit spacer, in columns. */
export const TIMELINE_GAP_MIN_COLUMNS = 2;

export interface TimelineLaneGap {
  after: number;
  columns: number;
  next: number;
}

/** Empty stretches of one lane wider than `TIMELINE_GAP_MIN_COLUMNS`. */
export function timelineLaneGaps(
  index: Map<string, Map<string, TimelineEntry>>,
  laneId: string,
  moments: readonly TimelineMoment[],
): TimelineLaneGap[] {
  const present: number[] = [];
  moments.forEach((moment, i) => {
    if (timelineEntryAt(index, laneId, moment.id)) present.push(i);
  });
  const gaps: TimelineLaneGap[] = [];
  for (let i = 1; i < present.length; i += 1) {
    const columns = present[i] - present[i - 1] - 1;
    if (columns >= TIMELINE_GAP_MIN_COLUMNS) gaps.push({ after: present[i - 1], columns, next: present[i] });
  }
  return gaps;
}

/** Number of marks a lane carries (unknown lanes count zero). */
/**
 * A mark is clickable when it carries a status (its moment anchor is the
 * target) or an explicit `href`. A status-less entry stays static.
 */
export function isTimelineMarkLinked(entry: TimelineEntry | undefined): entry is TimelineEntry {
  if (!entry) return false;
  if (typeof entry.href === 'string' && entry.href.length > 0) return true;
  return timelineStatusValue(entry.status) !== 'none';
}

/** Target of a mark: its own `href`, else the documented moment anchor. */
export function timelineMarkHref(entry: TimelineEntry, moment: TimelineMoment): string {
  return entry.href && entry.href.length > 0 ? entry.href : momentAnchor(moment.id);
}

/** Keyboard reach of the horizontal scroller; `null` keeps the native behaviour. */
export function nextTimelineScrollLeft(key: string, current: number, step: number, max: number): number | null {
  const clamp = (value: number) => Math.max(0, Math.min(max, value));
  switch (key) {
    case 'ArrowRight':
      return clamp(current + step);
    case 'ArrowLeft':
      return clamp(current - step);
    case 'Home':
      return 0;
    case 'End':
      return clamp(max);
    default:
      return null;
  }
}

/** Status matrix timeline: resolved cells and rows, shared with the Svelte host. */
export interface StatusMatrixTimelineProps {
  /** Moments, in the dossier chronology; the columns print in this order. */
  moments: readonly TimelineMoment[];
  /** Lanes (components); one row each, printed in this order. */
  lanes: readonly TimelineLane[];
  /** Lane/moment pairs; a missing pair prints an empty slot. */
  entries?: readonly TimelineEntry[];
  /** Cell text locale, used by the dates and the aria labels. */
  locale?: TimelineLocale;
  /** Accessible name of the figure; a generic label is used by default. */
  label?: string;
  /** Caption printed above the grid (title of the figure). */
  caption?: string;
  /** Show the status legend under the grid, or use "icon" for a closed disclosure. */
  legend?: boolean | "icon";
  /** Extra CSS class on the root figure. */
  class?: string;
}

export interface StatusMatrixTimelineCell {
  lane: TimelineLane;
  moment: TimelineMoment;
  status: TimelineMarkStatus;
  /** True when the entry exists, even with the `none` status. */
  linked: boolean;
  mark: string;
  href: string | null;
  title: string;
  ariaLabel: string;
}

export interface StatusMatrixTimelineRow {
  lane: TimelineLane;
  href: string | null;
  cells: StatusMatrixTimelineCell[];
}

export interface StatusMatrixTimelineModel {
  label: string;
  locale: TimelineLocale;
  groups: TimelineMonthGroup[];
  moments: readonly TimelineMoment[];
  rows: StatusMatrixTimelineRow[];
  columns: number;
}

/**
 * Resolves the matrix: month bands, one row per lane and one cell per
 * lane/moment pair, exactly like the Svelte host.
 */
export function buildStatusMatrixTimelineModel(props: StatusMatrixTimelineProps): StatusMatrixTimelineModel {
  const locale: TimelineLocale = props.locale === 'en' ? 'en' : 'fr';
  const moments = Array.isArray(props.moments) ? props.moments : [];
  const lanes = Array.isArray(props.lanes) ? props.lanes : [];
  const index = indexTimelineEntries(props.entries);

  const rows = lanes.map((lane) => {
    const cells = moments.map((moment): StatusMatrixTimelineCell => {
      const entry = timelineEntryAt(index, lane.id, moment.id);
      const status: TimelineMarkStatus = entry?.status ?? 'none';
      return {
        lane,
        moment,
        status,
        linked: entry !== undefined,
        mark: formatTimelineMark(status),
        href: isTimelineMarkLinked(entry) ? timelineMarkHref(entry, moment) : null,
        title: `${moment.number} · ${formatTimelineDate(moment.date, locale)} — ${entry?.caption ?? moment.label}`,
        ariaLabel: `${timelineCellLabel(lane, moment, locale)} — ${TIMELINE_STATUS_LABELS[locale][status]}`,
      };
    });
    return { lane, href: lane.href ?? null, cells };
  });

  return {
    label:
      props.label ?? props.caption ??
      (locale === 'fr'
        ? 'Frise matrice : moments par composant'
        : 'Status matrix timeline: moments per component'),
    locale,
    groups: timelineMonthGroups(moments, locale),
    moments,
    rows,
    columns: moments.length,
  };
}

export interface SwimlaneTimelineCard {
  moment: TimelineMoment;
  column: number;
  status: TimelineMarkStatus;
  mark: string;
  href: string | null;
  title: string;
  date: string;
  label: string;
  statusLabel: string;
  thumbnail?: string;
  thumbnailAlt?: string;
}

export interface SwimlaneTimelineGap {
  after: number;
  next: number;
  columns: number;
  title: string;
}

export interface SwimlaneTimelineLaneModel {
  lane: TimelineLane;
  href: string | null;
  cards: SwimlaneTimelineCard[];
  gaps: SwimlaneTimelineGap[];
}

export interface SwimlaneTimelineTick {
  moment: TimelineMoment;
  date: string;
  href: string;
}

export interface SwimlaneTimelineModel {
  label: string;
  locale: TimelineLocale;
  variant: 'timeline' | 'stacked';
  columns: number;
  ticks: SwimlaneTimelineTick[];
  lanes: SwimlaneTimelineLaneModel[];
}

/** Gap sentence of a locale, used by the spacer and its accessible name. */
export function swimlaneGapTitle(from: TimelineMoment, to: TimelineMoment, locale: TimelineLocale): string {
  return locale === 'fr'
    ? `Rien sur ce composant entre le ${formatTimelineDate(from.date, 'fr')} et le ${formatTimelineDate(to.date, 'fr')}.`
    : `Nothing on this component between ${formatTimelineDate(from.date, 'en')} and ${formatTimelineDate(to.date, 'en')}.`;
}

/** Swimlane timeline: lanes, cards and axis ticks, shared with the Svelte host. */
export interface SwimlaneTimelineProps {
  /** Shared time axis: every lane prints these moments, in this order. */
  moments: readonly TimelineMoment[];
  /** Lanes (components), printed top to bottom in this order. */
  lanes: readonly TimelineLane[];
  /** Lane/moment pairs; a missing pair leaves a gap in the lane. */
  entries?: readonly TimelineEntry[];
  /** Cell text locale (`formatTimelineDate`, aria labels, gap sentences). */
  locale?: TimelineLocale;
  /** `timeline` scrolls sideways; `stacked` wraps two cards per row. */
  variant?: 'timeline' | 'stacked';
  /** Accessible name of the figure. */
  label?: string;
  /** Figcaption printed above the lanes. */
  caption?: string;
  /** Explicit "nothing on this component between …" gap labels. */
  showGaps?: boolean;
  /** Extra CSS class on the root figure. */
  class?: string;
}

/** Resolves the swimlane: the shared axis and, per lane, cards and gaps. */
export function buildSwimlaneTimelineModel(props: SwimlaneTimelineProps): SwimlaneTimelineModel {
  const locale: TimelineLocale = props.locale === 'en' ? 'en' : 'fr';
  const variant: 'timeline' | 'stacked' = props.variant === 'stacked' ? 'stacked' : 'timeline';
  const moments = Array.isArray(props.moments) ? props.moments : [];
  const lanes = Array.isArray(props.lanes) ? props.lanes : [];
  const showGaps = props.showGaps !== false;
  const index = indexTimelineEntries(props.entries);

  const ticks: SwimlaneTimelineTick[] = moments.map((moment) => ({
    moment,
    date: formatTimelineDate(moment.date, locale),
    href: momentAnchor(moment.id),
  }));

  const laneModels: SwimlaneTimelineLaneModel[] = lanes.map((lane) => {
    const cards: SwimlaneTimelineCard[] = [];
    moments.forEach((moment, column) => {
      const entry = timelineEntryAt(index, lane.id, moment.id);
      if (!entry) return;
      const status: TimelineMarkStatus = entry.status ?? 'none';
      const date = formatTimelineDate(moment.date, locale);
      const label = entry.caption ?? moment.label;
      cards.push({
        moment,
        column,
        status,
        mark: formatTimelineMark(status),
        href: isTimelineMarkLinked(entry) ? timelineMarkHref(entry, moment) : null,
        title: `${moment.number} · ${date} — ${label}`,
        date,
        label,
        statusLabel: TIMELINE_STATUS_LABELS[locale][status],
        thumbnail: entry.thumbnail ?? moment.thumbnail ?? lane.thumbnail,
        thumbnailAlt: entry.thumbnail
          ? entry.thumbnailAlt
          : moment.thumbnail ? moment.thumbnailAlt : lane.thumbnailAlt,
      });
    });
    const gaps: SwimlaneTimelineGap[] =
      variant === 'timeline' && showGaps
        ? timelineLaneGaps(index, lane.id, moments).map((gap) => {
            const from = moments[gap.after];
            const to = moments[gap.next];
            return {
              after: gap.after,
              next: gap.next,
              columns: gap.columns,
              title: from && to ? swimlaneGapTitle(from, to, locale) : '',
            };
          })
        : [];
    return { lane, href: lane.href ?? null, cards, gaps };
  });

  return {
    label:
      props.label ??
      (locale === 'fr'
        ? 'Frise à couloirs : moments par composant'
        : 'Swimlane timeline: moments per component'),
    locale,
    variant,
    columns: moments.length,
    ticks,
    lanes: laneModels,
  };
}

/** Keep native link and page keyboard behaviour when the viewport has no overflow. */
export function scrollTimeline(event: KeyboardEvent, columns: number) {
  const node = event.currentTarget as HTMLElement;
  if (event.target !== node || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const max = node.scrollWidth - node.clientWidth;
  if (max <= 0) return;
  const step = node.scrollWidth / Math.max(1, columns);
  const next = nextTimelineScrollLeft(event.key, node.scrollLeft, step, max);
  if (next === null) return;
  event.preventDefault();
  node.scrollLeft = next;
}

export function swimlaneTimelineCellColumn(column: number): number {
  return column + 1;
}
