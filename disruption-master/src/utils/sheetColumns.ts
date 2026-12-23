/**
 * Finding columns in a hand-maintained sheet.
 *
 * Kept apart from the request handlers so the header rules can be tested
 * directly against the headings a real dump carries.
 */

/**
 * Builds a column locator over a header row. Matching is lenient — exact first,
 * then aliases, then a loose contains — because these sheets are hand-maintained
 * and header wording drifts.
 */
export function makeHeaderIndexer(
  headerCells: string[]
): (configured: string, aliases: string[]) => number {
  const cleanHeaders = headerCells.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));

  return (configured: string, aliases: string[]): number => {
    const targetClean = (configured || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (targetClean) {
      const exactIdx = cleanHeaders.indexOf(targetClean);
      if (exactIdx !== -1) return exactIdx;
    }
    for (const alias of aliases) {
      const aliasClean = alias.toLowerCase().replace(/[^a-z0-9]/g, '');
      const idx = cleanHeaders.indexOf(aliasClean);
      if (idx !== -1) return idx;
    }
    for (const alias of aliases) {
      const aliasClean = alias.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (aliasClean.length < 3) continue;
      // An empty header cell is "contained" in every alias, so it must never win.
      const idx = cleanHeaders.findIndex(
        (h) => h !== '' && (h.includes(aliasClean) || aliasClean.includes(h))
      );
      if (idx !== -1) return idx;
    }
    return -1;
  };
}

/** Where the Disruption Timings columns sit; -1 for one that is not there. */
export function timingColumns(headerCells: string[]): {
  idxOutlet: number;
  idxStart: number;
  idxEnd: number;
  idxId: number;
} {
  const findIndex = makeHeaderIndexer(headerCells);
  const idxOutlet = findIndex('outlet_id', [
    'outlet id',
    'outletid',
    'store id',
    'store_id',
    'storeid',
    'outlet',
  ]);
  // Narrow spellings first: the indexer falls back to substring matching, and a
  // bare 'start' has to be the last thing tried or it would claim any header
  // that merely contains the word.
  const idxStart = findIndex('disruption_start_ist', [
    'start_ist',
    'disruption start date & time',
    'disruption start date and time',
    'disruption start date time',
    'disruption start datetime',
    'start date & time',
    'start date and time',
    'start date time',
    'startdatetime',
    'disruption start time',
    'disruption start',
    'start time',
    'start',
  ]);
  // No bare 'end' here: it is a substring of 'vendor'.
  const idxEnd = findIndex('disruption_end_ist', [
    'end_ist',
    'disruption end date & time',
    'disruption end date and time',
    'disruption end date time',
    'disruption end datetime',
    'end date & time',
    'end date and time',
    'end date time',
    'enddatetime',
    'disruption end time',
    'end time',
    'endtime',
    'resolution time',
    'closure time',
    'resolved at',
  ]);
  const idxId = findIndex('disruption id', ['disruptionid']);
  return { idxOutlet, idxStart, idxEnd, idxId };
}
