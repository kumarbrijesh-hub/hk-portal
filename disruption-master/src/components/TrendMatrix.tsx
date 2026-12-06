/**
 * The day-by-day metric grid.
 *
 * One column per day, newest on the left, the ISO week above the date; one row
 * per measure, with the number printed in every cell and a heat tint behind it.
 *
 * The tint is a second encoding, never the only one. Every cell carries its
 * figure, every row says what it counts on hover, and the ramp is banded within
 * the row rather than against a fixed scale - 120 hours is a terrible day for
 * one store and a quiet one across the country, and a grid that paints both the
 * same says nothing. A row where every day is identical, zero included, stays
 * calm; the sheet this replaces painted all-zero rows solid red, which reads as
 * an emergency and means the opposite.
 *
 * Both header rows and the metric column stick while the grid scrolls, because
 * a wide grid is unreadable the moment you lose track of which day or which
 * measure you are looking at.
 */

import React from 'react';
import {
  DailyTrendMatrix,
  formatMetric,
  heatBand,
  MATRIX_METRICS,
  MatrixGroup,
} from '../utils/dailyTrendMatrix';

/** Band 0 is "no data" and gets no tint at all. */
const HEAT_CLASS: Record<number, string> = {
  0: 'dms-heat-none',
  1: 'dms-heat-1',
  2: 'dms-heat-2',
  3: 'dms-heat-3',
  4: 'dms-heat-4',
  5: 'dms-heat-5',
};

interface TrendMatrixProps {
  matrix: DailyTrendMatrix;
  /** Printed above each block when the grid is broken down by city or vendor. */
  showGroupHeadings: boolean;
}

function MatrixBlock({
  group,
  days,
  showHeading,
}: {
  group: MatrixGroup;
  days: DailyTrendMatrix['days'];
  showHeading: boolean;
}) {
  return (
    <div className="space-y-2">
      {showHeading && (
        <div className="flex items-baseline gap-2 px-1">
          <h4 className="text-sm font-bold text-slate-900">{group.label}</h4>
          <span className="text-[11px] text-slate-500">
            {group.recordCount} disruption{group.recordCount === 1 ? '' : 's'} in this window
          </span>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-xs border-collapse">
          <thead>
            {/* Week number, grouped visually above the dates it covers. */}
            <tr className="bg-slate-800 text-white">
              <th className="sticky left-0 z-20 bg-slate-800 py-2 px-3 text-left font-bold text-[11px] uppercase tracking-wider min-w-[220px]">
                Week No
              </th>
              <th className="py-2 px-3 text-center font-bold text-[11px] uppercase tracking-wider border-l border-slate-600 bg-slate-700">
                Period
              </th>
              {days.map((day, i) => {
                const newWeek = i === 0 || days[i - 1].isoWeek !== day.isoWeek;
                return (
                  <th
                    key={day.dateKey}
                    className={`py-2 px-3 text-center font-bold text-[11px] whitespace-nowrap ${
                      newWeek ? 'border-l-2 border-slate-500' : 'border-l border-slate-700'
                    }`}
                  >
                    {day.isoWeek ?? '—'}
                  </th>
                );
              })}
            </tr>
            <tr className="bg-slate-700 text-white">
              <th className="sticky left-0 z-20 bg-slate-700 py-2 px-3 text-left font-semibold text-[11px] uppercase tracking-wider">
                Date
              </th>
              <th className="py-2 px-3 text-center font-semibold text-[11px] whitespace-nowrap border-l border-slate-600 bg-slate-600">
                Whole window
              </th>
              {days.map((day, i) => {
                const newWeek = i === 0 || days[i - 1].isoWeek !== day.isoWeek;
                return (
                  <th
                    key={day.dateKey}
                    className={`py-2 px-3 text-center font-semibold text-[11px] whitespace-nowrap ${
                      newWeek ? 'border-l-2 border-slate-500' : 'border-l border-slate-600'
                    }`}
                  >
                    {day.label}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {MATRIX_METRICS.map((spec) => {
              const row = group.cells.get(spec.key);
              const rowValues = days.map((d) => row?.get(d.dateKey) ?? null);
              const periodValue = group.period.get(spec.key) ?? null;

              return (
                <React.Fragment key={spec.key}>
                  {spec.groupStart && (
                    <tr>
                      <td
                        colSpan={days.length + 2}
                        className="bg-slate-100 text-slate-600 text-[10px] font-bold uppercase tracking-wider py-1 px-3 sticky left-0"
                      >
                        {spec.groupStart}
                      </td>
                    </tr>
                  )}
                  <tr className="border-t border-slate-200">
                    <th
                      scope="row"
                      title={spec.hint}
                      className="sticky left-0 z-10 bg-white py-2 px-3 text-right font-semibold text-slate-700 whitespace-nowrap border-r border-slate-200"
                    >
                      {spec.label}
                    </th>
                    {/* The window total sits beside the label, not out at the
                        far end where it needs a scroll to reach. */}
                    <td className="py-2 px-3 text-center font-bold text-slate-900 bg-slate-50 border-r-2 border-slate-300 whitespace-nowrap">
                      {formatMetric(periodValue, spec)}
                    </td>
                    {days.map((day, i) => {
                      const value = row?.get(day.dateKey) ?? null;
                      const band = heatBand(value, rowValues, spec.worse);
                      const newWeek = i === 0 || days[i - 1].isoWeek !== day.isoWeek;
                      return (
                        <td
                          key={day.dateKey}
                          title={`${spec.label} · ${day.label}`}
                          className={`py-2 px-3 text-center font-mono tabular-nums whitespace-nowrap ${
                            HEAT_CLASS[band]
                          } ${newWeek ? 'border-l-2 border-slate-300' : 'border-l border-slate-100'}`}
                        >
                          {formatMetric(value, spec)}
                        </td>
                      );
                    })}
                  </tr>
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export const TrendMatrix: React.FC<TrendMatrixProps> = ({ matrix, showGroupHeadings }) => {
  if (matrix.days.length === 0 || matrix.groups.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 py-10 text-center text-xs text-slate-500">
        No disruptions match these filters, so there is nothing to chart.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {matrix.groups.map((group) => (
        <MatrixBlock
          key={group.key}
          group={group}
          days={matrix.days}
          showHeading={showGroupHeadings}
        />
      ))}
    </div>
  );
};
