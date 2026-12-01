import React from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import type { DistributionGroupItem } from '../../types/patientOverview';
import { OVERVIEW_COLORS, SYMPTOM_GROUP_COLORS } from '../../theme/overviewTokens';

interface SymptomDistributionDonutProps {
  distribution: DistributionGroupItem[];
  days: number;
}

const FRIENDLY_GROUP_NAME: Record<string, string> = {
  Vasomotor: 'Hot flashes & night sweats',
  Sleep: 'Sleep',
  'Mood & Mind': 'Mood & mind',
  'Physical & Other': 'Physical & other',
};

export const SymptomDistributionDonut: React.FC<SymptomDistributionDonutProps> = ({
  distribution,
  days,
}) => {
  // Sort slices & legend in descending order by share_pct / burden_points
  const sortedDistribution = [...distribution].sort(
    (a, b) => b.share_pct - a.share_pct || b.burden_points - a.burden_points
  );
  const totalPoints = sortedDistribution.reduce((sum, item) => sum + item.burden_points, 0);
  const nonZero = sortedDistribution.filter((d) => d.burden_points > 0);
  const topGroup = nonZero.length > 0 ? nonZero[0] : null;

  return (
    <div
      className="bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] flex flex-col justify-between h-full space-y-4"
      style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
    >
      <div>
        <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
          Where your symptoms are concentrated
        </h3>
        <p className="text-xs text-[var(--text-secondary)]">
          Share of logged symptom intensity ({days}d)
        </p>
      </div>

      {totalPoints === 0 ? (
        <div className="py-10 text-center text-xs text-[var(--text-secondary)]">
          No symptoms recorded in this period.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="relative h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={nonZero}
                  dataKey="burden_points"
                  nameKey="group"
                  cx="50%"
                  cy="50%"
                  innerRadius={44}
                  outerRadius={68}
                  paddingAngle={2}
                >
                  {nonZero.map((entry) => (
                    <Cell
                      key={entry.group}
                      fill={SYMPTOM_GROUP_COLORS[entry.group]?.strong || OVERVIEW_COLORS.sageStrong}
                      stroke={OVERVIEW_COLORS.cardBg}
                      strokeWidth={2}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(_value: number, name: string, props: any) => [
                    `${props?.payload?.share_pct ?? 0}% of logged intensity`,
                    FRIENDLY_GROUP_NAME[name] || name,
                  ]}
                  contentStyle={{
                    backgroundColor: OVERVIEW_COLORS.cardBg,
                    borderColor: OVERVIEW_COLORS.cardBorder,
                    borderRadius: '10px',
                    fontSize: '11px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>

            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
              <span className="font-serif text-xl font-bold text-[var(--text-primary)] tabular-nums">
                {topGroup ? `${topGroup.share_pct}%` : '—'}
              </span>
              <span className="text-[10px] text-[var(--text-secondary)] font-medium leading-tight">
                {topGroup ? FRIENDLY_GROUP_NAME[topGroup.group] || topGroup.group : ''}
              </span>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-[var(--card-border)]">
            {sortedDistribution.map((item, idx) => (
              <div
                key={item.group}
                className="flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor:
                        SYMPTOM_GROUP_COLORS[item.group]?.strong || OVERVIEW_COLORS.sageStrong,
                    }}
                    aria-hidden="true"
                  />
                  <span className={`truncate ${idx === 0 ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-primary)]'}`}>
                    {FRIENDLY_GROUP_NAME[item.group] || item.group}
                  </span>
                </div>
                <span className="font-semibold text-[var(--text-primary)] tabular-nums shrink-0 ml-2">
                  {item.share_pct}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
