/**
 * The trend as a day-by-day metric sheet.
 *
 * The line chart next door answers "is this city getting worse week on week".
 * This answers the question the floor actually asks every morning: what did
 * yesterday look like, and the day before, and the day before that - across
 * every measure at once, in one grid you can read down a column or along a row.
 *
 * Shape is deliberate and comes from the sheet this replaces: one column per
 * day, newest on the left, with the ISO week above the date; one row per
 * measure. A column is a day's whole story, a row is one measure's trend, and
 * the eye can do both without a control to switch between them.
 *
 * Two things worth being explicit about.
 *
 * A record belongs to the day its disruption STARTED, not the days it spanned.
 * A 40-hour outage counts once, on the day it began, with all 40 hours against
 * that day. Splitting hours across days would make Total Downtime stop agreeing
 * with the Dur column everyone reads on the board, and "which day went wrong"
 * is a question about when things broke.
 *
 * Day and Night are decided by the start time, on the boundary below, and the
 * page says which boundary it used. Any split of a clock has to be chosen
 * rather than discovered, and a number whose definition is invisible is worse
 * than no number - the sheet this came from had these rows reading zero
 * throughout, which is what happens when nobody can see how they were meant to
 * be filled.
 */

import { Disruption } from '../types';
import { parseISTTimestamp } from './dateUtils';
import { closureHoursFor } from './performanceSummary';
import { isoWeekOf } from './repeatOffender';
import { runHours } from './ticketInstances';

/** Day runs 06:00 to 17:59 IST; Night is 18:00 to 05:59. */
export const DAY_WINDOW_START_HOUR = 6;
export const DAY_WINDOW_END_HOUR = 18;

export const DAY_NIGHT_NOTE =
  'Day = 06:00–17:59 IST, Night = 18:00–05:59 IST, by the time the disruption started.';

/** What the columns are split by, on top of the filters already applied. */
export type TrendBreakdown = 'overall' | 'city' | 'vendor';

export const BREAKDOWN_LABELS: Record<TrendBreakdown, string> = {
  overall: 'Everything together',
  city: 'City-wise',
  vendor: 'Vendor-wise',
};

export type MatrixMetricKey =
  | 'totalDowntime'
  | 'disruptionCount'
  | 'affectedStores'
  | 'mttr'
  | 'meanDowntime'
  | 'repeatedStores'
  | 'repeatedStoresRate'
  | 'dayCount'
  | 'dayDowntime'
  | 'dayMeanDowntime'
  | 'nightCount'
  | 'nightDowntime'
  | 'nightMeanDowntime';

export interface MatrixMetricSpec {
  key: MatrixMetricKey;
  label: string;
  /** One line explaining exactly what the number counts. */
  hint: string;
  decimals: number;
  suffix?: string;
  /**
   * Which end of the range is bad, for the heat ramp. Every measure here is
   * "more is worse", but saying so per metric means a future one that is not
   * cannot be coloured backwards by accident.
   */
  worse: 'high' | 'low';
  /** Starts a visual group in the table. */
  groupStart?: string;
}

/** Row order, top to bottom. */
export const MATRIX_METRICS: MatrixMetricSpec[] = [
  {
    key: 'totalDowntime',
    label: 'Total Downtime (hrs)',
    hint: 'Every disruption that started that day, its own running time added up',
    decimals: 1,
    worse: 'high',
  },
  {
    key: 'disruptionCount',
    label: 'Total Disruption Count',
    hint: 'Disruption rows raised that day',
    decimals: 0,
    worse: 'high',
  },
  {
    key: 'affectedStores',
    label: 'Total Affected Stores (Unique)',
    hint: 'Distinct outlets - a store that went down twice counts once',
    decimals: 0,
    worse: 'high',
  },
  {
    key: 'mttr',
    label: 'Mean time to resolve (MTTR)',
    hint: 'Start to closure, averaged over the records that have actually closed',
    decimals: 2,
    worse: 'high',
  },
  {
    key: 'meanDowntime',
    label: 'Mean Downtime (hrs)',
    hint: 'Total downtime divided by the disruption count, open records included',
    decimals: 2,
    worse: 'high',
  },
  {
    key: 'repeatedStores',
    label: 'Repeated Stores',
    hint: 'Outlets with more than one disruption on the same day',
    decimals: 0,
    worse: 'high',
  },
  {
    key: 'repeatedStoresRate',
    label: 'Repeated Stores Rate (%)',
    hint: 'Repeated stores as a share of the stores affected that day',
    decimals: 0,
    suffix: '%',
    worse: 'high',
  },
  {
    key: 'dayCount',
    label: 'Disruptions in Day',
    hint: 'Started between 06:00 and 17:59 IST',
    decimals: 0,
    worse: 'high',
    groupStart: 'Day shift',
  },
  {
    key: 'dayDowntime',
    label: 'Total Downtime in Day (hrs)',
    hint: 'Downtime of the disruptions that started in the day window',
    decimals: 1,
    worse: 'high',
  },
  {
    key: 'dayMeanDowntime',
    label: 'Mean Downtime in Day (hrs)',
    hint: 'Day-window downtime divided by the day-window count',
    decimals: 2,
    worse: 'high',
  },
  {
    key: 'nightCount',
    label: 'Disruptions in Night',
    hint: 'Started between 18:00 and 05:59 IST',
    decimals: 0,
    worse: 'high',
    groupStart: 'Night shift',
  },
  {
    key: 'nightDowntime',
    label: 'Total Downtime in Night (hrs)',
    hint: 'Downtime of the disruptions that started in the night window',
    decimals: 1,
    worse: 'high',
  },
  {
    key: 'nightMeanDowntime',
    label: 'Mean Downtime in Night (hrs)',
    hint: 'Night-window downtime divided by the night-window count',
    decimals: 2,
    worse: 'high',
  },
];

export interface MatrixDay {
  /** YYYY-MM-DD, the key everything is bucketed on. */
  dateKey: string;
  /** "26-Nov-2026", the way the sheet prints it. */
  label: string;
  /** The ISO week number people say out loud. */
  isoWeek: number | null;
}

export interface MatrixGroup {
  key: string;
  label: string;
  /** metric -> dateKey -> value. A missing day is null, never zero. */
  cells: Map<MatrixMetricKey, Map<string, number | null>>;
  /** The same measures over the whole window, for the Period column. */
  period: Map<MatrixMetricKey, number | null>;
  /** Rows behind this group, for ranking groups worst-first. */
  recordCount: number;
}

export interface DailyTrendMatrix {
  /** Newest first - the sheet reads left to right as "today, yesterday, ...". */
  days: MatrixDay[];
  groups: MatrixGroup[];
  /** Rows with no readable start, which cannot be put on a day. */
  undatedRecords: number;
}

export const UNGROUPED_LABEL = 'Not set';

/** YYYY-MM-DD for a record, preferring the explicit start-date field. */
function dateKeyOf(d: Disruption): string | null {
  if (d.disruptionStartDate && /^\d{4}-\d{2}-\d{2}$/.test(d.disruptionStartDate)) {
    return d.disruptionStartDate;
  }
  const ms = parseISTTimestamp(d.disruptionStartDateTime);
  if (ms === null) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

/** "26-Nov-2026" from a YYYY-MM-DD key. */
export function matrixDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, d)));
  // en-GB gives "26 Nov 2026"; the sheet reads "26-Nov-2026".
  return formatted.replace(/ /g, '-');
}

/**
 * The hour the disruption started, 0-23 IST.
 *
 * The explicit start-time field is preferred because it is what the operator
 * typed; the timestamp is the fallback for records that arrived from a sheet.
 */
function startHourOf(d: Disruption): number | null {
  const explicit = (d.disruptionStartTime || '').trim();
  const match = /^(\d{1,2}):(\d{2})/.exec(explicit);
  if (match) {
    const hour = Number(match[1]);
    if (hour >= 0 && hour <= 23) return hour;
  }
  const ms = parseISTTimestamp(d.disruptionStartDateTime);
  if (ms === null) return null;
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      hour12: false,
    }).format(new Date(ms))
  );
  return Number.isFinite(hour) ? hour % 24 : null;
}

/** True when the start falls in the day window. Null hour counts as neither. */
export function isDayShift(d: Disruption): boolean | null {
  const hour = startHourOf(d);
  if (hour === null) return null;
  return hour >= DAY_WINDOW_START_HOUR && hour < DAY_WINDOW_END_HOUR;
}

function groupKeyOf(d: Disruption, breakdown: TrendBreakdown): { key: string; label: string } {
  if (breakdown === 'overall') return { key: 'ALL', label: 'All selected records' };
  const raw =
    breakdown === 'city' ? (d.city || '').trim() : (d.currentVendor || d.vendor || '').trim();
  if (!raw) return { key: '\u0000UNGROUPED', label: UNGROUPED_LABEL };
  return { key: raw.toUpperCase(), label: raw };
}

function round(n: number, places: number): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

/** Everything one bucket of records says, as the metric values. */
function measureBucket(records: Disruption[]): Map<MatrixMetricKey, number | null> {
  const out = new Map<MatrixMetricKey, number | null>();

  const perOutlet = new Map<string, number>();
  let totalDowntime = 0;
  let dayCount = 0;
  let dayDowntime = 0;
  let nightCount = 0;
  let nightDowntime = 0;
  let closureSum = 0;
  let closureCount = 0;

  for (const d of records) {
    const hours = runHours(d) ?? 0;
    totalDowntime += hours;

    const outlet = (d.outletId || '').trim().toUpperCase();
    if (outlet) perOutlet.set(outlet, (perOutlet.get(outlet) ?? 0) + 1);

    const shift = isDayShift(d);
    if (shift === true) {
      dayCount += 1;
      dayDowntime += hours;
    } else if (shift === false) {
      nightCount += 1;
      nightDowntime += hours;
    }

    const closure = closureHoursFor(d);
    if (closure !== null) {
      closureSum += closure;
      closureCount += 1;
    }
  }

  const affected = perOutlet.size;
  const repeated = [...perOutlet.values()].filter((n) => n > 1).length;

  out.set('totalDowntime', round(totalDowntime, 1));
  out.set('disruptionCount', records.length);
  out.set('affectedStores', affected);
  // Null rather than 0 when nothing has closed yet: "we have not resolved any
  // of these" is not the same statement as "we resolved them instantly".
  out.set('mttr', closureCount > 0 ? round(closureSum / closureCount, 2) : null);
  out.set('meanDowntime', records.length > 0 ? round(totalDowntime / records.length, 2) : null);
  out.set('repeatedStores', repeated);
  out.set('repeatedStoresRate', affected > 0 ? round((repeated / affected) * 100, 0) : null);
  out.set('dayCount', dayCount);
  out.set('dayDowntime', round(dayDowntime, 1));
  out.set('dayMeanDowntime', dayCount > 0 ? round(dayDowntime / dayCount, 2) : null);
  out.set('nightCount', nightCount);
  out.set('nightDowntime', round(nightDowntime, 1));
  out.set('nightMeanDowntime', nightCount > 0 ? round(nightDowntime / nightCount, 2) : null);

  return out;
}

export interface MatrixFilters {
  breakdown: TrendBreakdown;
  /** Group labels to keep. Empty means every group. */
  groups: string[];
  /** Cities to narrow to before grouping. Empty means every city. */
  cities: string[];
  /** Vendors to narrow to before grouping. Empty means every vendor. */
  vendors: string[];
  /** How many days of columns, counted back from the newest day with data. */
  days: number;
}

/**
 * Builds the grid.
 *
 * The day axis comes from the records that survived the filters, newest first,
 * capped at `days` columns. A day inside that window with nothing in it is kept
 * as a column of zeroes rather than dropped: a quiet day is information, and
 * closing the gap up would make a week with one bad day look like a bad week.
 */
export function buildDailyTrendMatrix(
  disruptions: Disruption[],
  filters: MatrixFilters
): DailyTrendMatrix {
  const wantedGroups = new Set(filters.groups.map((g) => g.trim().toUpperCase()));
  const wantedCities = new Set(filters.cities.map((c) => c.trim().toUpperCase()));
  const wantedVendors = new Set(filters.vendors.map((v) => v.trim().toUpperCase()));

  let undatedRecords = 0;
  const kept: { record: Disruption; dateKey: string }[] = [];

  for (const d of disruptions) {
    if (wantedCities.size > 0 && !wantedCities.has((d.city || '').trim().toUpperCase())) continue;
    if (wantedVendors.size > 0) {
      const vendor = (d.currentVendor || d.vendor || '').trim().toUpperCase();
      if (!wantedVendors.has(vendor)) continue;
    }

    const { key, label } = groupKeyOf(d, filters.breakdown);
    if (wantedGroups.size > 0) {
      const matchKey = key === '\u0000UNGROUPED' ? UNGROUPED_LABEL.toUpperCase() : label.toUpperCase();
      if (!wantedGroups.has(matchKey)) continue;
    }

    const dateKey = dateKeyOf(d);
    if (dateKey === null) {
      undatedRecords += 1;
      continue;
    }
    kept.push({ record: d, dateKey });
  }

  // The axis: every day from the newest with data, going back, so the window is
  // a real stretch of calendar rather than "the last N days that had an outage".
  const presentDays = [...new Set(kept.map((k) => k.dateKey))].sort((a, b) => b.localeCompare(a));
  const days: MatrixDay[] = [];
  if (presentDays.length > 0) {
    const [y, m, dd] = presentDays[0].split('-').map(Number);
    const cursor = new Date(Date.UTC(y, m - 1, dd));
    for (let i = 0; i < filters.days; i += 1) {
      const dateKey = cursor.toISOString().slice(0, 10);
      // Stop once the window runs past the oldest record rather than padding
      // out empty months at the end of the grid.
      if (dateKey < presentDays[presentDays.length - 1]) break;
      days.push({
        dateKey,
        label: matrixDayLabel(dateKey),
        isoWeek: isoWeekOf(`${dateKey} 12:00:00`)?.week ?? null,
      });
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
  }
  const axis = new Set(days.map((d) => d.dateKey));

  /** groupKey -> dateKey -> records */
  const buckets = new Map<string, { label: string; byDay: Map<string, Disruption[]>; all: Disruption[] }>();
  for (const { record, dateKey } of kept) {
    if (!axis.has(dateKey)) continue;
    const { key, label } = groupKeyOf(record, filters.breakdown);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { label, byDay: new Map(), all: [] };
      buckets.set(key, bucket);
    }
    bucket.all.push(record);
    const list = bucket.byDay.get(dateKey);
    if (list) list.push(record);
    else bucket.byDay.set(dateKey, [record]);
  }

  const groups: MatrixGroup[] = [...buckets.entries()].map(([key, bucket]) => {
    const cells = new Map<MatrixMetricKey, Map<string, number | null>>();
    for (const metric of MATRIX_METRICS) cells.set(metric.key, new Map());

    for (const day of days) {
      const records = bucket.byDay.get(day.dateKey) ?? [];
      const measured = measureBucket(records);
      for (const metric of MATRIX_METRICS) {
        cells.get(metric.key)!.set(day.dateKey, measured.get(metric.key) ?? null);
      }
    }

    return {
      key,
      label: bucket.label,
      cells,
      // Measured over the whole window in one pass, so unique stores and MTTR
      // are right for the period instead of being averages of daily averages.
      period: measureBucket(bucket.all),
      recordCount: bucket.all.length,
    };
  });

  // Worst first, on the measure the grid leads with.
  groups.sort((a, b) => {
    const diff = (b.period.get('totalDowntime') ?? 0) - (a.period.get('totalDowntime') ?? 0);
    if (diff !== 0) return diff;
    return a.label.localeCompare(b.label);
  });

  return { days, groups, undatedRecords };
}

/**
 * Where a value sits in its own row, as one of five bands, for the heat ramp.
 *
 * Banded on the row's own range rather than a fixed scale: 120 hours is a
 * terrible day for one store and a quiet one across the country, and a grid
 * that colours both the same says nothing. Returns 0 for "no data" so the cell
 * can be left plain.
 */
export function heatBand(
  value: number | null,
  rowValues: (number | null)[],
  worse: 'high' | 'low'
): 0 | 1 | 2 | 3 | 4 | 5 {
  if (value === null) return 0;
  const present = rowValues.filter((v): v is number => v !== null);
  if (present.length === 0) return 0;
  const min = Math.min(...present);
  const max = Math.max(...present);
  // Every day the same: nothing to rank, so nothing is highlighted. Without
  // this an all-zero row came out solid red, which is what the sheet did and
  // is the opposite of what an all-zero row means.
  if (max === min) return 1;
  const ratio = (value - min) / (max - min);
  const scaled = worse === 'high' ? ratio : 1 - ratio;
  if (scaled < 0.2) return 1;
  if (scaled < 0.4) return 2;
  if (scaled < 0.6) return 3;
  if (scaled < 0.8) return 4;
  return 5;
}

/** The printed form of a cell: the number, or an em dash when there is none. */
export function formatMetric(value: number | null, spec: MatrixMetricSpec): string {
  if (value === null) return '—';
  return `${value.toFixed(spec.decimals)}${spec.suffix ?? ''}`;
}

/** Distinct values of a field in the data, for the filter dropdowns. */
export function availableValues(
  disruptions: Disruption[],
  field: 'city' | 'vendor'
): string[] {
  const seen = new Set<string>();
  let hasBlank = false;
  for (const d of disruptions) {
    const raw =
      field === 'city' ? (d.city || '').trim() : (d.currentVendor || d.vendor || '').trim();
    if (raw) seen.add(raw);
    else hasBlank = true;
  }
  const list = [...seen].sort((a, b) => a.localeCompare(b));
  if (hasBlank) list.push(UNGROUPED_LABEL);
  return list;
}
