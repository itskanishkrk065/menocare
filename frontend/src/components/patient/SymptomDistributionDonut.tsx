import React from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import type { DistributionGroupItem } from '../../types/patientOverview';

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

const GROUP_COLORS: Record<string, string> = {
  Vasomotor: '#C96A4B',
  Sleep: '#527772',
  'Mood & Mind': '#4D6B53',
  'Physical & Other': '#9B8AA6',
};

export const SymptomDistributionDonut: React.FC<SymptomDistributionDonutProps> = ({
  distribution,
  days,
}) => {
  const totalPoints = distribution.reduce((sum, item) => sum + item.burden_points, 0);
  const nonZero = distribution.filter((d) => d.burden_points > 0);

  return (
    <div className="bg-cream rounded-2xl p-4 sm:p-5 border border-[#E2DBD0] shadow-warm-sm flex flex-col justify-between h-full space-y-3">
      <div>
        <h3 className="font-serif text-base font-semibold text-charcoal">
          Your symptom groups
        </h3>
        <p className="text-[11px] text-charcoal-muted">
          Share of recorded symptom points ({days}d)
        </p>
      </div>

      {totalPoints === 0 ? (
        <div className="py-10 text-center text-xs text-charcoal-muted">
          No symptom points recorded in this period.
        </div>
      ) : (
        <div className="space-y-3">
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
                      fill={GROUP_COLORS[entry.group] || '#4D6B53'}
                      stroke="#FAF5ED"
                      strokeWidth={2}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: number, name: string, props: any) => [
                    `${value}/${totalPoints} pts (${props?.payload?.share_pct ?? 0}%)`,
                    FRIENDLY_GROUP_NAME[name] || name,
                  ]}
                  contentStyle={{
                    backgroundColor: '#FFFDF9',
                    borderColor: '#E2DBD0',
                    borderRadius: '10px',
                    fontSize: '11px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>

            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="font-serif text-xl font-bold text-charcoal tabular-nums">
                {totalPoints}
              </span>
              <span className="text-[10px] text-charcoal-muted font-medium">pts</span>
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#E2DBD0]/60">
            {distribution.map((item) => (
              <div
                key={item.group}
                className="flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: GROUP_COLORS[item.group] || '#4D6B53' }}
                    aria-hidden="true"
                  />
                  <span className="text-charcoal truncate">
                    {FRIENDLY_GROUP_NAME[item.group] || item.group}
                  </span>
                </div>
                <span className="font-semibold text-charcoal tabular-nums shrink-0 ml-2">
                  {item.share_pct}%{' '}
                  <span className="font-normal text-charcoal-muted">
                    ({item.burden_points})
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
