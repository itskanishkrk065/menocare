import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus, Sparkles, type LucideIcon } from 'lucide-react';
import type { PatientOverviewResponse } from '../../types/patientOverview';
import { Chip, GROUP_COLOR, Sparkline, strings, type Level } from '../kit';
import { changeText, collectTrends, directionLabel, type TrendItem } from './insightsModel';
import { FactList, shortDate, type Fact } from './ui';

/** The trends of the period as tiles: a name, a big value, a change and a line with its real gaps. */

const S = strings.insights;
const DEFAULT_GROUP = 'Physical & Other';

/** Each symptom group keeps its own pastel, everywhere in the app. */
const GROUP_TINT: Record<string, { tint: string; ink: string }> = {
  Vasomotor: { tint: 'var(--mc-kit-blush-fill)', ink: 'var(--mc-kit-blush-ink)' },
  Sleep: { tint: 'var(--lavender-fill, #f4f0f8)', ink: 'var(--lavender-text, #654b7c)' },
  'Mood & Mind': { tint: 'var(--mc-kit-sand-fill)', ink: 'var(--mc-kit-sand-ink)' },
  [DEFAULT_GROUP]: { tint: 'var(--powder-blue-fill, #e9f1f7)', ink: 'var(--powder-blue-text, #2f5f8a)' },
};

const groupColor = (group: string) => GROUP_COLOR[group] ?? GROUP_COLOR[DEFAULT_GROUP];

function chipFor(trend: TrendItem): { tone: Level | 'neutral'; icon: LucideIcon; text: string } {
  const change = changeText(trend.item);
  if (trend.direction === 'newly_reported') return { tone: 'neutral', icon: Sparkles, text: S.newLabel };
  const tone: Level | 'neutral' = trend.direction === 'improving' ? 'mild' : trend.direction === 'worsening' ? 'higher' : 'neutral';
  const icon = change.arrow === 'down' ? ArrowDownRight : change.arrow === 'up' ? ArrowUpRight : Minus;
  return { tone, icon, text: change.text };
}

const valueText = (trend: TrendItem) => (trend.value !== null ? String(Math.round(trend.value * 10) / 10) : '–');

export const TrendTile: React.FC<{ trend: TrendItem; onOpen: () => void }> = ({ trend, onOpen }) => {
  const palette = GROUP_TINT[trend.group] ?? GROUP_TINT[DEFAULT_GROUP];
  const chip = chipFor(trend);
  const summary = S.summary.trend(trend.item.name, valueText(trend), directionLabel(trend.direction).toLowerCase());
  return (
    <button
      type="button"
      className="mc-kit-tile"
      style={{ ['--mc-kit-tint' as string]: palette.tint, ['--mc-kit-ink' as string]: palette.ink }}
      onClick={onOpen}
      aria-label={summary}
    >
      <span className="flex items-start justify-between gap-2 w-full">
        <span className="mc-kit-tile__label flex-1 min-w-0">{trend.item.name}</span>
        <Chip tone={chip.tone} icon={chip.icon}>
          {chip.text}
        </Chip>
      </span>
      <span className="mc-kit-tile__value">
        {valueText(trend)}
        <span className="mc-kit-tile__unit">/4</span>
      </span>
      <Sparkline points={trend.points} color={groupColor(trend.group)} summary={summary} height={48} />
    </button>
  );
};

/** The same trend opened wide: the engine's sentence, a tall line with its gaps, and the numbers behind the change. */
export const TrendDetail: React.FC<{ trend: TrendItem }> = ({ trend }) => {
  const { item } = trend;
  const change = changeText(item);
  const chip = chipFor(trend);
  const [currentStart, currentEnd] = String(item.current_period || '').split(' to ');
  const [previousStart, previousEnd] = String(item.previous_period || '').split(' to ');
  const first = trend.points[0]?.date;
  const last = trend.points[trend.points.length - 1]?.date;

  const rows: Fact[] = [
    { label: S.sheet.daysLogged, value: `${item.current_obs_count} this period · ${item.previous_obs_count} before` },
    {
      label: S.sheet.intensity,
      value: change.arrow === 'same' ? S.sheet.noChange : S.sheet.vsBefore(change.text.replace(/\s/, ' ')),
    },
  ];
  if (currentStart && currentEnd) rows.push({ label: S.sheet.thisPeriod, value: `${shortDate(currentStart)} to ${shortDate(currentEnd)}` });
  if (previousStart && previousEnd) rows.push({ label: S.sheet.previousPeriod, value: `${shortDate(previousStart)} to ${shortDate(previousEnd)}` });

  return (
    <div className="mc-kit-stack">
      <div className="flex items-center gap-2 flex-wrap">
        <Chip tone={chip.tone} icon={chip.icon}>
          {chip.text}
        </Chip>
        <Chip tone="neutral">{directionLabel(trend.direction)}</Chip>
      </div>
      <p className="text-[16px] leading-relaxed text-[var(--text-primary)] m-0">{item.summary_text}</p>
      <div className="rounded-2xl px-3 pt-3 pb-2" style={{ background: 'var(--surface-secondary, #eff2f0)' }}>
        <Sparkline points={trend.points} color={groupColor(trend.group)} summary={S.summary.trend(trend.item.name, valueText(trend), directionLabel(trend.direction).toLowerCase())} height={120} />
        <div className="flex justify-between text-[14px] font-semibold text-[var(--text-secondary)] mt-1 tabular-nums">
          <span>{shortDate(first)}</span>
          <span>{shortDate(last)}</span>
        </div>
      </div>
      <span className="mc-kit-secondary">{S.sheet.chartNote}</span>
      <FactList rows={rows} />
      <span className="mc-kit-secondary">{S.sheet.notDiagnosis}</span>
    </div>
  );
};

/** Every symptom of the period as a row, for when there are more than fit on the screen. */
export const TrendList: React.FC<{ overview: PatientOverviewResponse; onOpen: (trend: TrendItem) => void }> = ({ overview, onOpen }) => (
  <div className="mc-mob-card overflow-hidden divide-y divide-[var(--border-hairline)]">
    {collectTrends(overview).map((trend) => {
      const chip = chipFor(trend);
      const summary = S.summary.trend(trend.item.name, valueText(trend), directionLabel(trend.direction).toLowerCase());
      return (
        <button key={trend.item.code} type="button" className="mc-mob-pt-sparkrow" onClick={() => onOpen(trend)} aria-label={summary}>
          <Sparkline points={trend.points} color={groupColor(trend.group)} summary={summary} height={30} />
          <span className="mc-kit-symptom__name">{trend.item.name}</span>
          <Chip tone={chip.tone} icon={chip.icon}>
            {chip.text}
          </Chip>
        </button>
      );
    })}
  </div>
);
