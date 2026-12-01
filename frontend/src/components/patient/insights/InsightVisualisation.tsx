import React, { useMemo, useState } from 'react';
import type { PatientOverviewResponse } from '../../../types/patientOverview';

interface InsightVisualisationProps {
  conditionCode: string;
  history: any[];
  overview: PatientOverviewResponse | null;
}

interface TimelineDay {
  date: string;
  shortDate: string;
  bleedingStatus: string | null;
  pelvicIntensity: number | null;
  hasRecord: boolean;
}

export const InsightVisualisation: React.FC<InsightVisualisationProps> = ({
  conditionCode,
  history,
  overview,
}) => {
  const code = conditionCode.toUpperCase();
  const isCyclePattern =
    code === 'FUNCTIONAL_OVARIAN_CYST' ||
    code === 'PCOD_PCOS' ||
    code === 'UTERINE_FIBROIDS' ||
    code === 'RED_PMB';

  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const timelineDays: TimelineDay[] = useMemo(() => {
    const byDate = new Map<string, any>();
    for (const h of history || []) {
      const d = String(h?.date || h?.assessment_date || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) byDate.set(d, h);
    }

    const endIso =
      overview?.period?.end_date ||
      Array.from(byDate.keys()).sort().pop() ||
      new Date().toISOString().slice(0, 10);
    const end = new Date(`${endIso}T00:00:00Z`);
    const out: TimelineDay[] = [];

    for (let offset = 13; offset >= 0; offset--) {
      const d = new Date(end);
      d.setUTCDate(end.getUTCDate() - offset);
      const iso = d.toISOString().slice(0, 10);
      const rec = byDate.get(iso);
      const bleed = rec?.bleeding?.status && rec.bleeding.status !== 'none' ? String(rec.bleeding.status) : null;
      const pelvic = typeof rec?.bleeding?.pelvic_pain_intensity === 'number'
        ? rec.bleeding.pelvic_pain_intensity
        : null;

      out.push({
        date: iso,
        shortDate: `${d.getUTCMonth() + 1}/${d.getUTCDate()}`,
        bleedingStatus: bleed,
        pelvicIntensity: pelvic,
        hasRecord: Boolean(rec),
      });
    }
    return out;
  }, [history, overview?.period?.end_date]);

  if (isCyclePattern) {
    const activeDay = selectedDate ? timelineDays.find((d) => d.date === selectedDate) : null;

    return (
      <div className="rounded-xl p-3.5 bg-[var(--page-bg)] border border-[var(--card-border)] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--text-secondary)]">
          <span className="font-semibold text-[var(--text-primary)]">14-day cycle &amp; comfort timeline</span>
          <span>Tap a date to inspect</span>
        </div>

        <div className="grid grid-cols-7 sm:grid-cols-14 gap-1.5" role="group" aria-label="14-day cycle and discomfort timeline">
          {timelineDays.map((d) => {
            const hasDiscomfort = (d.pelvicIntensity ?? 0) > 0;
            const isSelected = selectedDate === d.date;
            const dotStyle = d.bleedingStatus
              ? 'bg-[#C25D48] text-white border-[#C25D48]'
              : hasDiscomfort
              ? 'bg-[#E0B04F] text-[#2C241E] border-[#E0B04F]'
              : d.hasRecord
              ? 'bg-[var(--sage-fill)] text-[var(--sage-text)] border-[#78A684]/50'
              : 'bg-transparent text-[var(--text-secondary)] border-dashed border-[var(--card-border)]';

            return (
              <button
                key={d.date}
                type="button"
                onClick={() => setSelectedDate(isSelected ? null : d.date)}
                aria-label={`${d.date}: ${
                  d.bleedingStatus ? `Bleeding (${d.bleedingStatus})` : 'No bleeding'
                }${hasDiscomfort ? `, pelvic discomfort ${d.pelvicIntensity}/4` : ''}${
                  !d.hasRecord ? ', no record' : ''
                }`}
                aria-pressed={isSelected}
                className={`min-h-[42px] rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[13px] font-medium transition-all ${dotStyle} ${
                  isSelected ? 'ring-2 ring-[var(--primary)] ring-offset-1' : ''
                }`}
              >
                <span className="text-[11px] leading-none tabular-nums">{d.shortDate}</span>
                {hasDiscomfort && d.bleedingStatus && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FFE28A]" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[13px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#C25D48]" /> Bleeding recorded
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#E0B04F]" /> Discomfort recorded
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--sage-fill)] border border-[#78A684]/50" /> Recorded, none
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full border border-dashed border-[var(--card-border)]" /> No record
          </span>
        </div>

        {activeDay && (
          <div className="p-2.5 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-sm flex flex-wrap items-center justify-between gap-2">
            <strong className="text-[var(--text-primary)] tabular-nums">{activeDay.date}</strong>
            <span className="text-[var(--text-secondary)]">
              {!activeDay.hasRecord
                ? 'No check-in recorded on this date.'
                : [
                    activeDay.bleedingStatus ? `Bleeding: ${activeDay.bleedingStatus}` : 'No bleeding',
                    activeDay.pelvicIntensity !== null
                      ? `Pelvic discomfort: ${activeDay.pelvicIntensity}/4`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
            </span>
          </div>
        )}
      </div>
    );
  }

  // Symptom / Fatigue trend sparkline for non-cycle patterns (missing days kept as gaps)
  const series = (overview?.burden_series || []).slice(-14);
  const validPts = series.filter((p) => typeof p.burden === 'number');
  if (validPts.length === 0) return null;

  const w = 320;
  const h = 64;
  const segments: string[] = [];
  let current: string[] = [];
  series.forEach((pt, idx) => {
    if (typeof pt.burden !== 'number') {
      if (current.length > 0) {
        segments.push(current.join(' '));
        current = [];
      }
      return;
    }
    const x = series.length > 1 ? (idx / (series.length - 1)) * (w - 16) + 8 : w / 2;
    const y = h - 8 - (Math.min(24, Math.max(0, pt.burden)) / 24) * (h - 16);
    current.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  });
  if (current.length > 0) segments.push(current.join(' '));

  return (
    <div className="rounded-xl p-3.5 bg-[var(--page-bg)] border border-[var(--card-border)] space-y-1.5">
      <div className="flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
        <span className="font-semibold text-[var(--text-primary)]">14-day symptom score trend</span>
        <span>{validPts.length} recorded days</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-16" role="img" aria-label="14-day symptom score trend with missing days shown as gaps">
        {segments.map((pts, i) => (
          <polyline
            key={i}
            fill="none"
            stroke="var(--primary)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={pts}
          />
        ))}
      </svg>
    </div>
  );
};
