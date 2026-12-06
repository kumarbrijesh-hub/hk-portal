import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CalendarRange,
  Download,
  Image as ImageIcon,
  Info,
  LineChart as LineChartIcon,
  LayoutGrid,
  Table as TableIcon,
  Truck,
} from 'lucide-react';
import { Disruption } from '../types';
import { BrandMark } from './BrandMark';
import { LineSeries, LineTrendChart } from './LineTrendChart';
import { MultiSelect } from './MultiSelect';
import {
  availableGroups,
  availableWeeks,
  buildCityTrendReport,
  seriesValues,
  TREND_METRIC_HINTS,
  TREND_METRIC_LABELS,
  TrendDimension,
  TrendMetric,
} from '../utils/cityTrends';
import {
  availableValues,
  buildDailyTrendMatrix,
  BREAKDOWN_LABELS,
  DAY_NIGHT_NOTE,
  formatMetric,
  MATRIX_METRICS,
  TrendBreakdown,
} from '../utils/dailyTrendMatrix';
import { TrendMatrix } from './TrendMatrix';
import { exportActiveReportToPNG } from '../utils/reportExport';
import { formatReportGeneratedTimestamp, getReportFileTimestamp } from '../utils/dateUtils';

/**
 * Week-over-week trend, by city or by vendor.
 *
 * The question this page answers is "is it getting worse, and where" - which is
 * change over time, so it is a line chart and not the count grid the Weekly
 * Count page already provides.
 *
 * Series colours come from the house categorical palette in slot order, keyed to
 * the group name rather than to its rank: dropping a city from the filter must
 * not repaint the ones that remain. Eight is the cap because a ninth hue would
 * have to be invented, and an invented hue is not a validated one.
 */

const REPORT_ELEMENT_ID = 'city-trends-report';

/**
 * Categorical slots 1-8, as CSS custom properties so dark mode swaps them in
 * one stylesheet rule. Validated with the palette validator against this app's
 * own surfaces - light #ffffff, dark #121a2c - on the adjacent pairlist that
 * line charts use: every check passes in both modes (worst adjacent CVD ΔE 9.1
 * light / 8.4 dark, worst adjacent normal-vision ΔE 19.6 light / 19.3 dark).
 * Three light slots sit under 3:1 against white, which is why this page always
 * ships direct end labels and a table view rather than leaving colour to carry
 * the reading on its own.
 */
const SERIES_VARS = [
  'var(--dms-series-1)',
  'var(--dms-series-2)',
  'var(--dms-series-3)',
  'var(--dms-series-4)',
  'var(--dms-series-5)',
  'var(--dms-series-6)',
  'var(--dms-series-7)',
  'var(--dms-series-8)',
];

const MAX_SERIES = SERIES_VARS.length;

/** Default span when the page opens: enough weeks to see a shape. */
const DEFAULT_WEEKS = 8;

const METRIC_ORDER: TrendMetric[] = ['disruptions', 'instances', 'hours'];

/**
 * How many days of columns the grid opens with, and the windows on offer.
 *
 * Three weeks fits a wide screen without scrolling and covers "this week and
 * the two before it", which is the comparison people actually make. Longer
 * windows are there, and scroll.
 */
const DEFAULT_DAY_WINDOW = 21;
const DAY_WINDOW_OPTIONS = [7, 14, 21, 30, 60, 90];

function csvCell(value: string | number): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

interface CityTrendsViewProps {
  disruptions: Disruption[];
}

export const CityTrendsView: React.FC<CityTrendsViewProps> = ({ disruptions }) => {
  const [dimension, setDimension] = useState<TrendDimension>('city');
  const [metric, setMetric] = useState<TrendMetric>('disruptions');
  const [selectedWeeks, setSelectedWeeks] = useState<string[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [selectedCities, setSelectedCities] = useState<string[]>([]);
  const [tableChoice, setTableChoice] = useState<boolean | null>(null);
  const [isGeneratingPng, setIsGeneratingPng] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);

  /**
   * Which of the two readings is on screen.
   *
   * The grid opens by default. It is the one that answers "what has been
   * happening", measure by measure and day by day, which is the question asked
   * every morning; the weekly lines answer the narrower "is this city's count
   * trending up", which is worth keeping but is not the front page.
   */
  const [viewMode, setViewMode] = useState<'matrix' | 'lines'>('matrix');
  const [breakdown, setBreakdown] = useState<TrendBreakdown>('overall');
  const [matrixCities, setMatrixCities] = useState<string[]>([]);
  const [matrixVendors, setMatrixVendors] = useState<string[]>([]);
  const [matrixGroups, setMatrixGroups] = useState<string[]>([]);
  const [dayWindow, setDayWindow] = useState<number>(DEFAULT_DAY_WINDOW);

  const weeks = useMemo(() => availableWeeks(disruptions), [disruptions]);
  const weekOptions = useMemo(() => weeks.map((w) => w.shortLabel), [weeks]);
  const cityOptions = useMemo(() => availableGroups(disruptions, 'city'), [disruptions]);
  const vendorOptions = useMemo(() => availableValues(disruptions, 'vendor'), [disruptions]);
  const groupOptions = useMemo(() => availableGroups(disruptions, dimension), [disruptions, dimension]);
  /** The blocks the grid can be split into, once a breakdown is chosen. */
  const matrixGroupOptions = useMemo(
    () => (breakdown === 'overall' ? [] : availableValues(disruptions, breakdown)),
    [disruptions, breakdown]
  );

  // Changing what the grid is split by invalidates whichever blocks were picked,
  // and clears the scope filter that just stopped being shown - a filter still
  // narrowing the data from behind a control nobody can see is the worst kind
  // of wrong number.
  useEffect(() => {
    setMatrixGroups([]);
    if (breakdown === 'city') setMatrixCities([]);
    if (breakdown === 'vendor') setMatrixVendors([]);
  }, [breakdown]);

  const matrix = useMemo(
    () =>
      buildDailyTrendMatrix(disruptions, {
        breakdown,
        groups: matrixGroups,
        cities: matrixCities,
        vendors: matrixVendors,
        days: dayWindow,
      }),
    [disruptions, breakdown, matrixGroups, matrixCities, matrixVendors, dayWindow]
  );

  // Open on the most recent weeks rather than on everything: a year of history
  // in one line chart is a scribble.
  useEffect(() => {
    if (weekOptions.length === 0 || selectedWeeks.length > 0) return;
    setSelectedWeeks(weekOptions.slice(0, DEFAULT_WEEKS));
    // Only ever seeds the empty state; the reader's own choice is never
    // overwritten on a data refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekOptions.length]);

  // Switching the grouping invalidates whatever groups were picked.
  useEffect(() => {
    setSelectedGroups([]);
  }, [dimension]);

  const weekIndices = useMemo(() => {
    if (selectedWeeks.length === 0) return [];
    const byLabel = new Map(weeks.map((w) => [w.shortLabel, w.weekIndex]));
    return selectedWeeks.map((l) => byLabel.get(l)).filter((v): v is number => v !== undefined);
  }, [selectedWeeks, weeks]);

  const report = useMemo(
    () =>
      buildCityTrendReport(disruptions, {
        dimension,
        weekIndices,
        groups: selectedGroups,
        cities: dimension === 'vendor' ? selectedCities : [],
        metric,
      }),
    [disruptions, dimension, weekIndices, selectedGroups, selectedCities, metric]
  );

  /**
   * Colour is keyed to the group name, not to its position in the ranked list,
   * so filtering the chart never repaints the survivors. The slot order itself
   * is the CVD-safety mechanism, so it is walked in order over the stable
   * alphabetical list rather than over the ranking.
   */
  const colourFor = useMemo(() => {
    const map = new Map<string, string>();
    groupOptions.forEach((label, i) => {
      map.set(label.toUpperCase(), SERIES_VARS[i % SERIES_VARS.length]);
    });
    return map;
  }, [groupOptions]);

  const plotted = report.rows.slice(0, MAX_SERIES);
  const folded = report.rows.length - plotted.length;

  /**
   * Direct end-of-line labels are drawn at four series or fewer. Past that the
   * only things carrying identity are the legend and the colour - and three of
   * the light-mode slots sit under 3:1 against white, which is a documented
   * relief case: the numbers have to be visible, not merely available behind a
   * toggle. So the table opens itself once the labels drop off, and the
   * reader's own choice still wins over that.
   */
  const labelsOnChart = plotted.length <= 4;
  const showTable = tableChoice ?? !labelsOnChart;

  const series: LineSeries[] = plotted.map((row) => ({
    key: row.key,
    label: row.label,
    color: colourFor.get(row.label.toUpperCase()) ?? SERIES_VARS[0],
    values: seriesValues(row, report.weeks, metric),
  }));

  const categories = report.weeks.map((w) => w.shortLabel);
  const categoryTitles = report.weeks.map((w) => w.longLabel);

  const dimensionLabel = dimension === 'city' ? 'City' : 'Vendor';
  const scopeNote =
    dimension === 'vendor' && selectedCities.length > 0
      ? ` in ${selectedCities.join(', ')}`
      : '';

  const handleDownloadPng = async () => {
    setIsGeneratingPng(true);
    setExportNote(null);
    try {
      await exportActiveReportToPNG(
        REPORT_ELEMENT_ID,
        `${dimensionLabel}_Trend_${getReportFileTimestamp()}.png`
      );
      setExportNote('PNG downloaded.');
    } catch (err: any) {
      setExportNote(err?.message || 'Could not generate the PNG.');
    } finally {
      setIsGeneratingPng(false);
      setTimeout(() => setExportNote(null), 4000);
    }
  };

  /**
   * The grid, as the same shape on disk as on screen.
   *
   * Week number above the date, one row per measure, the window total next to
   * the label - so a spreadsheet opened from this reads like the page it came
   * from rather than like a dump that has to be pivoted first. Blocks are
   * stacked with their heading, the way they stack on screen.
   */
  const downloadMatrixCsv = () => {
    const lines: string[] = [];
    const dayCols = matrix.days.map((d) => d.dateKey);

    for (const group of matrix.groups) {
      if (breakdown !== 'overall') lines.push(csvCell(group.label));
      lines.push(['Week No', '', ...matrix.days.map((d) => d.isoWeek ?? '')].map(csvCell).join(','));
      lines.push(['Date', 'Whole window', ...matrix.days.map((d) => d.label)].map(csvCell).join(','));
      for (const spec of MATRIX_METRICS) {
        const row = group.cells.get(spec.key);
        lines.push(
          [
            csvCell(spec.label),
            csvCell(formatMetric(group.period.get(spec.key) ?? null, spec)),
            ...dayCols.map((key) => csvCell(formatMetric(row?.get(key) ?? null, spec))),
          ].join(',')
        );
      }
      lines.push('');
    }
    lines.push(csvCell(DAY_NIGHT_NOTE));

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Daily_Metrics_${breakdown}_${getReportFileTimestamp()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCsv = () => {
    if (viewMode === 'matrix') {
      downloadMatrixCsv();
      return;
    }
    const header = [dimensionLabel, ...report.weeks.map((w) => `W${w.isoWeek}`), 'Total'];
    const lines = [header.map(csvCell).join(',')];
    for (const row of report.rows) {
      lines.push(
        [
          csvCell(row.label),
          ...report.weeks.map((w) => csvCell(row.cells.get(w.weekIndex)?.[metric] ?? 0)),
          csvCell(row.total[metric]),
        ].join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dimensionLabel}_Trend_${TREND_METRIC_LABELS[metric]}_${getReportFileTimestamp()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div id="city-trends-page" className="space-y-6">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="bg-slate-800 px-6 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-700 flex items-center justify-center shrink-0">
              <LineChartIcon className="w-5 h-5 text-sky-300" />
            </div>
            <div>
              <h2 className="text-lg font-black uppercase tracking-wider text-white">Trend Dashboard</h2>
              <p className="text-xs text-slate-400">
                {viewMode === 'matrix'
                  ? 'Every measure, day by day — overall, city-wise or vendor-wise.'
                  : 'Week by week, by ISO week number — where it is getting worse, and who it belongs to.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2" data-export-exclude="true">
            <button
              id="download-trend-png-btn"
              type="button"
              onClick={handleDownloadPng}
              disabled={isGeneratingPng}
              className="px-3.5 py-2.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-100 font-semibold text-xs transition flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <ImageIcon className="w-4 h-4" />
              <span>{isGeneratingPng ? 'Rendering…' : 'PNG'}</span>
            </button>
            <button
              id="download-trend-csv-btn"
              type="button"
              onClick={handleDownloadCsv}
              className="px-3.5 py-2.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-100 font-semibold text-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {exportNote && (
          <div className="px-6 py-2 bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
            {exportNote}
          </div>
        )}

        {/* Filters: one row, above everything they scope. */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200" data-export-exclude="true">
          <div className="flex flex-wrap items-start gap-4">
            {/* Which reading is on screen. First control in the row, because
                everything after it belongs to one mode or the other. */}
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">View</span>
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                <button
                  id="trend-view-matrix"
                  type="button"
                  onClick={() => setViewMode('matrix')}
                  title="Every measure, day by day"
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                    viewMode === 'matrix' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Daily metrics
                </button>
                <button
                  id="trend-view-lines"
                  type="button"
                  onClick={() => setViewMode('lines')}
                  title="One measure, week over week, as lines"
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                    viewMode === 'lines' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <LineChartIcon className="w-3.5 h-3.5" />
                  Weekly lines
                </button>
              </div>
            </div>

            {viewMode === 'matrix' && (
              <>
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Break down by
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                    {(['overall', 'city', 'vendor'] as TrendBreakdown[]).map((b) => (
                      <button
                        key={b}
                        id={`trend-breakdown-${b}`}
                        type="button"
                        onClick={() => setBreakdown(b)}
                        title={BREAKDOWN_LABELS[b]}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                          breakdown === b ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {b === 'overall' ? (
                          <LayoutGrid className="w-3.5 h-3.5" />
                        ) : b === 'city' ? (
                          <Building2 className="w-3.5 h-3.5" />
                        ) : (
                          <Truck className="w-3.5 h-3.5" />
                        )}
                        {b === 'overall' ? 'Overall' : b === 'city' ? 'City' : 'Vendor'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Only offered once there is something to split into blocks. */}
                {breakdown !== 'overall' && (
                  <MultiSelect
                    id="trend-matrix-group-select"
                    label={breakdown === 'city' ? 'Which cities' : 'Which vendors'}
                    options={matrixGroupOptions}
                    selected={matrixGroups}
                    onChange={setMatrixGroups}
                    allLabel={breakdown === 'city' ? 'All cities' : 'All vendors'}
                    searchable
                  />
                )}

                {/* The scope filters, minus whichever one the breakdown is
                    already doing - two city controls side by side ("which
                    cities" and "within cities") is one control too many, and
                    the reader has to work out which is which. */}
                {breakdown !== 'city' && (
                  <MultiSelect
                    id="trend-matrix-city-select"
                    label="Within cities"
                    options={cityOptions}
                    selected={matrixCities}
                    onChange={setMatrixCities}
                    allLabel="All cities"
                    searchable
                  />
                )}

                {breakdown !== 'vendor' && (
                  <MultiSelect
                    id="trend-matrix-vendor-select"
                    label="Within vendors"
                    options={vendorOptions}
                    selected={matrixVendors}
                    onChange={setMatrixVendors}
                    allLabel="All vendors"
                    searchable
                  />
                )}

                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Days shown
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                    {DAY_WINDOW_OPTIONS.map((n) => (
                      <button
                        key={n}
                        id={`trend-days-${n}`}
                        type="button"
                        onClick={() => setDayWindow(n)}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                          dayWindow === n ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {viewMode === 'lines' && (
              <>
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Group by</span>
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                <button
                  id="trend-dimension-city"
                  type="button"
                  onClick={() => setDimension('city')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                    dimension === 'city' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  City
                </button>
                <button
                  id="trend-dimension-vendor"
                  type="button"
                  onClick={() => setDimension('vendor')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                    dimension === 'vendor' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Truck className="w-3.5 h-3.5" />
                  Vendor
                </button>
              </div>
            </div>

            <MultiSelect
              id="trend-week-select"
              label="Weeks"
              options={weekOptions}
              selected={selectedWeeks}
              onChange={setSelectedWeeks}
              allLabel="All weeks"
              searchable
            />

            <MultiSelect
              id="trend-group-select"
              label={dimension === 'city' ? 'Cities' : 'Vendors'}
              options={groupOptions}
              selected={selectedGroups}
              onChange={setSelectedGroups}
              allLabel={dimension === 'city' ? 'All cities' : 'All vendors'}
              searchable
              maxSelected={MAX_SERIES}
              capNote={`At most ${MAX_SERIES} lines — past that the colours stop being distinguishable.`}
            />

            {/* Vendor view only: "which vendor breaks most in Delhi" is a vendor
                chart scoped to a city, so the city filter becomes a scope. */}
            {dimension === 'vendor' && (
              <MultiSelect
                id="trend-city-scope-select"
                label="Within cities"
                options={cityOptions}
                selected={selectedCities}
                onChange={setSelectedCities}
                allLabel="All cities"
                searchable
              />
            )}

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Measure</span>
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                {METRIC_ORDER.map((m) => (
                  <button
                    key={m}
                    id={`trend-metric-${m}`}
                    type="button"
                    onClick={() => setMetric(m)}
                    title={TREND_METRIC_HINTS[m]}
                    className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                      metric === m ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {TREND_METRIC_LABELS[m]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">View</span>
              <button
                id="trend-table-toggle"
                type="button"
                onClick={() => setTableChoice(!showTable)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <TableIcon className="w-3.5 h-3.5" />
                {showTable ? 'Hide numbers' : 'Show numbers'}
              </button>
            </div>
              </>
            )}
          </div>
        </div>

        {/* What gets captured in the PNG. */}
        <div id={REPORT_ELEMENT_ID} className="bg-white">
          <div className="px-6 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <BrandMark size="sm" />
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <CalendarRange className="w-3.5 h-3.5 text-slate-400" />
              {viewMode === 'matrix' ? (
                <>
                  {matrix.days.length} day{matrix.days.length === 1 ? '' : 's'}
                  {matrix.groups.length > 1 ? ` · ${matrix.groups.length} blocks` : ''} · generated{' '}
                  {formatReportGeneratedTimestamp()}
                </>
              ) : (
                <>
                  {report.weeks.length} week{report.weeks.length === 1 ? '' : 's'} · generated{' '}
                  {formatReportGeneratedTimestamp()}
                </>
              )}
            </span>
          </div>

          {viewMode === 'matrix' && (
            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Daily metrics
                    {breakdown === 'overall' ? '' : `, ${breakdown === 'city' ? 'city' : 'vendor'}-wise`}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Newest day first. Each disruption counts on the day it started, with its whole
                    downtime against that day.
                  </p>
                </div>
                {/* The ramp, said once, so a tint never has to be guessed at. */}
                <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                  <span className="font-semibold uppercase tracking-wider">Better</span>
                  {[1, 2, 3, 4, 5].map((band) => (
                    <span
                      key={band}
                      className={`dms-heat-${band} inline-block w-6 h-3.5 rounded-sm border border-slate-200`}
                    />
                  ))}
                  <span className="font-semibold uppercase tracking-wider">Worse</span>
                  <span className="ml-1">(within each row)</span>
                </div>
              </div>

              <TrendMatrix matrix={matrix} showGroupHeadings={breakdown !== 'overall'} />

              <div className="flex items-start gap-2 rounded-lg bg-blue-50 border border-blue-200 px-3 py-2">
                <Info className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                <p className="text-[11px] text-slate-700 leading-relaxed">
                  {DAY_NIGHT_NOTE} MTTR averages only the disruptions that have actually closed, so
                  it reads as a dash on a day where nothing has;{' '}
                  <strong>Mean Downtime</strong> includes the ones still open, which is why the two
                  differ. Colour is ranked inside each row, so a row where every day is the same —
                  all zeroes included — stays calm.
                  {matrix.undatedRecords > 0 && (
                    <>
                      {' '}
                      {matrix.undatedRecords} row{matrix.undatedRecords === 1 ? '' : 's'} have no
                      readable start time and are not on any day.
                    </>
                  )}
                </p>
              </div>
            </div>
          )}

          {viewMode === 'lines' && (
          <div className="p-5">
            <LineTrendChart
              categories={categories}
              categoryTitles={categoryTitles}
              series={series}
              title={`${TREND_METRIC_LABELS[metric]} per week, by ${dimensionLabel.toLowerCase()}${scopeNote}`}
              subtitle={TREND_METRIC_HINTS[metric]}
              valueSuffix={metric === 'hours' ? 'h' : ''}
              height={320}
              emptyMessage="No disruption falls in the selected weeks."
              footnote={
                metric === 'instances'
                  ? 'Instances are counted inside each week, so a ticket whose runs straddle a Sunday counts once in each of the two weeks. The Total column counts it once over the whole span.'
                  : undefined
              }
            />

            {/* Caveats sit with the chart, not in a help page. */}
            {(folded > 0 || report.undatedRecords > 0 || report.ungroupedRecords > 0) && (
              <div className="mt-3 flex items-start gap-2 rounded-lg bg-blue-50 border border-blue-200 px-3 py-2">
                <Info className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                <p className="text-[11px] text-slate-700 leading-relaxed">
                  {folded > 0 && (
                    <>
                      {folded} more {dimension === 'city' ? 'city' : 'vendor'}
                      {folded === 1 ? '' : 's'} {folded === 1 ? 'is' : 'are'} in the data but not plotted — the
                      chart holds {MAX_SERIES} lines. They are all in the numbers table and the CSV.{' '}
                    </>
                  )}
                  {report.undatedRecords > 0 && (
                    <>
                      {report.undatedRecords} row{report.undatedRecords === 1 ? '' : 's'} have no readable
                      start time and cannot be put in a week.{' '}
                    </>
                  )}
                  {report.ungroupedRecords > 0 && (
                    <>
                      {report.ungroupedRecords} row{report.ungroupedRecords === 1 ? '' : 's'} have no{' '}
                      {dimension} recorded and are grouped under “Not set”.
                    </>
                  )}
                </p>
              </div>
            )}

            {/* The table view. The relief rule requires it: three light-mode
                slots are under 3:1 against white, so every value a line carries
                is reachable without reading a colour. */}
            {showTable && (
              <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 text-slate-600 uppercase tracking-wider">
                    <tr>
                      <th className="px-3 py-2.5 text-left font-bold">{dimensionLabel}</th>
                      {report.weeks.map((w) => (
                        <th key={w.weekIndex} className="px-3 py-2.5 text-right font-bold" title={w.longLabel}>
                          W{w.isoWeek}
                        </th>
                      ))}
                      <th className="px-3 py-2.5 text-right font-bold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.rows.length === 0 && (
                      <tr>
                        <td
                          colSpan={report.weeks.length + 2}
                          className="px-3 py-8 text-center text-slate-500"
                        >
                          Nothing in the selected weeks.
                        </td>
                      </tr>
                    )}
                    {report.rows.map((row, i) => (
                      <tr key={row.key} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-semibold text-slate-800">
                          <span className="inline-flex items-center gap-2">
                            {i < MAX_SERIES ? (
                              <span
                                aria-hidden="true"
                                className="inline-block w-3.5 h-0.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor:
                                    colourFor.get(row.label.toUpperCase()) ?? SERIES_VARS[0],
                                }}
                              />
                            ) : (
                              <span aria-hidden="true" className="inline-block w-3.5 shrink-0" />
                            )}
                            {row.label}
                          </span>
                        </td>
                        {report.weeks.map((w) => {
                          const cell = row.cells.get(w.weekIndex);
                          return (
                            <td
                              key={w.weekIndex}
                              className={`px-3 py-2.5 text-right font-mono ${
                                cell ? 'text-slate-700' : 'text-slate-300'
                              }`}
                            >
                              {cell ? cell[metric] : '—'}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900">
                          {row.total[metric]}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          )}
        </div>
      </div>
    </div>
  );
};
