/**
 * Live Update as a running log.
 *
 * Every update ever posted against a disruption is already kept in
 * `updateHistory`; `latestLiveUpdate` only ever holds the most recent one. The
 * tracker and the report want the whole run - "this was added, then this, then
 * this" - so that a glance at one cell tells the full story without opening the
 * record.
 *
 * Who posted which update, and when, stays out of this deliberately. That is
 * the audit log's job - it shows updatedBy and updatedAt per entry - and
 * keeping the two separate is what lets this read as a story of the disruption
 * rather than a list of edits. It also keeps the report's cell down to the
 * sentences themselves, which is the whole reason anyone reads it.
 */

import { Disruption, DisruptionUpdateHistory } from '../types';
import { hoursBetween } from './dateUtils';

/**
 * Whether an update actually says something.
 *
 * Trimming to non-empty is not enough. Posting used to demand a live update
 * sentence before it would save at all, and the way round that was to type a
 * single dot - so the log carries entries whose whole text is "." or "-" or
 * ",". Those read out as "Internet issue on the store, ." in the column and in
 * the report, which is the stray punctuation that was reported. An update has
 * content when it has at least one letter or digit in it; punctuation on its
 * own is somebody getting past a form, not an account of the disruption.
 *
 * They are only hidden, never deleted - the audit trail still shows every one
 * of them against the POC who saved it, which is the point of having it.
 */
function hasReadableContent(text?: string): boolean {
  return /[\p{L}\p{N}]/u.test(text || '');
}

/**
 * Oldest first, so the log reads top to bottom in the order things happened.
 *
 * Two kinds of entry are left out. Entries marked auditOnly are the server's
 * own record of an administrative correction - an owner fixing a CC FRT or RAC
 * FRT figure - and are not an account of the disruption; letting one through
 * put "Owner corrected the response time..." into the Live Update column and
 * from there into the report, where it read to everyone downstream as a site
 * update. Entries with no readable content are the dots and dashes described
 * above. Both stay in the audit trail, which is where a change of either kind
 * is meant to be read.
 */
function orderedHistory(d: Disruption): DisruptionUpdateHistory[] {
  return [...(d.updateHistory || [])]
    .filter((u) => !u.auditOnly)
    .filter((u) => hasReadableContent(u.updateText))
    .sort((a, b) => (a.updatedAt || '').localeCompare(b.updatedAt || ''));
}

/**
 * One update, flattened to a single line.
 *
 * An update typed with line breaks in it would otherwise be indistinguishable
 * from two updates once they are joined, and a report cell is read as one line
 * per update.
 */
function oneLine(text?: string): string {
  return (text || '').replace(/\s+/g, ' ').trim();
}

export interface LiveUpdateEntry {
  /**
   * Kept for ordering and as a stable React key only - never displayed. Dates
   * belong in the audit log, not in the Live Update column.
   */
  updatedAt: string;
  text: string;
}

/** The running log as structured entries, for rendering in the UI. */
export function liveUpdateEntries(d: Disruption): LiveUpdateEntry[] {
  const history = orderedHistory(d);
  if (history.length === 0) {
    // Same content test as the history, or a record whose only update is a dot
    // would come back through the fallback having just been filtered out.
    const latest = oneLine(d.latestLiveUpdate);
    return hasReadableContent(latest)
      ? [{ updatedAt: (d.lastUpdatedAt || '').trim(), text: latest }]
      : [];
  }
  return history.map((u) => ({
    updatedAt: (u.updatedAt || '').trim(),
    text: oneLine(u.updateText),
  }));
}

/**
 * The running log as one block of text, oldest first, joined with commas so it
 * reads as one continuous account rather than a list.
 *
 * "Temperature is not maintained" plus, hours later, "RAC aligned at site"
 * comes out as "Temperature is not maintained, RAC aligned at site".
 *
 * Trailing punctuation is dropped only where a comma is about to follow, so the
 * comma does not land after a stray period. The last update keeps its own full
 * stop, and punctuation inside any update is left alone - that is the author's
 * sentence, not our separator.
 */
export function cumulativeLiveUpdate(d: Disruption): string {
  const texts = liveUpdateEntries(d)
    .map((e) => e.text.trim())
    .filter(Boolean);

  return texts
    .map((text, i) => (i === texts.length - 1 ? text : text.replace(/[.,;\s]+$/, '')))
    .join(', ');
}

/**
 * The report's Live Update cell: the identifiers and ownership someone needs to
 * act on the row, followed by the running log.
 *
 * This lives inside the existing Live Update column on purpose. The report's
 * column list stays exactly as it was, and the one cell people actually read
 * and forward becomes self-contained - which disruption, which outlet, who
 * holds the AMC, whose machine it is, and who on CC owns it.
 */
/**
 * How long the disruption ran: end time minus start time, in hours.
 *
 * Empty until the end time is known, which normally arrives with the timing
 * sheet or a timing CSV upload. Never a running count - a disruption with no
 * end time has no duration yet, and saying otherwise would read as fact.
 */
export function disruptionDurationHours(d: Disruption): number | null {
  return hoursBetween(d.disruptionStartDateTime, d.endTime);
}

/** The same figure as text, for a report cell or a table. */
export function disruptionDurationLabel(d: Disruption): string {
  const hours = disruptionDurationHours(d);
  return hours === null ? '' : `${hours.toFixed(2)} Hrs`;
}

export function liveUpdateReportBlock(d: Disruption): string {
  const lines: string[] = [];

  const detail = (label: string, value?: string) => {
    const shown = (value || '').trim();
    if (shown) lines.push(`${label}: ${shown}`);
  };

  detail('Disruption ID', d.disruptionId);
  detail('Outlet ID', d.outletId);
  detail('AMC Coverage', d.amcCoverage);
  detail('Machine / Current Vendor', d.currentVendor || d.vendor);
  detail('Cold POC', d.coldPocName2 || d.pocName);
  detail('CC POC', d.ccPoc);
  // How long the store was actually down, end minus start. Separate from the
  // resolution TAT: that one is measured to the resolving step, this one to the
  // end time the timing sheet reports.
  detail('Disruption End Time', d.endTime);
  detail('Disruption Duration', disruptionDurationLabel(d));

  const log = cumulativeLiveUpdate(d);
  if (log) {
    lines.push('Live Updates:');
    lines.push(log);
  }

  return lines.join('\n');
}

/** How many updates the log holds, for the "3 updates" counter on a cell. */
export function liveUpdateCount(d: Disruption): number {
  return liveUpdateEntries(d).length;
}
