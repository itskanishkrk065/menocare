import React from 'react';

export const MENO_TOOLTIP_CONTENT_STYLE: React.CSSProperties = {
  backgroundColor: 'var(--card-bg)',
  borderColor: 'var(--card-border)',
  borderWidth: 1,
  borderStyle: 'solid',
  borderRadius: '12px',
  boxShadow: '0 8px 24px -6px rgba(27, 36, 34, 0.12)',
  color: 'var(--text-primary)',
  fontSize: '12px',
  padding: '8px 12px',
};

export const MENO_TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: 'var(--text-secondary)',
  fontWeight: 600,
  fontSize: '11.5px',
  marginBottom: '4px',
};

export const MENO_TOOLTIP_ITEM_STYLE: React.CSSProperties = {
  color: 'var(--text-primary)',
  fontSize: '12px',
  padding: '1px 0',
};

export const MENO_GRID_PROPS = {
  strokeDasharray: '3 4',
  vertical: false,
  stroke: 'var(--chart-grid)',
  strokeOpacity: 0.85,
} as const;

export const MENO_AXIS_TICK = {
  fontSize: 11,
  fill: 'var(--chart-axis)',
} as const;

export function MenoChartTooltip({
  active,
  payload,
  label,
  labelFormatter,
  valueSuffix = '',
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number | string; color?: string; stroke?: string }>;
  label?: string | number;
  labelFormatter?: (label: string | number) => string;
  valueSuffix?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;

  const formattedLabel = labelFormatter && label !== undefined ? labelFormatter(label) : label;

  return (
    <div className="rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] shadow-warm-lg px-3 py-2.5 text-[12px] min-w-[140px]">
      {formattedLabel !== undefined && formattedLabel !== '' && (
        <p className="text-[11px] font-semibold text-[var(--text-secondary)] mb-1.5 tabular-nums">
          {formattedLabel}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.name || idx}`} className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] truncate">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || entry.stroke || 'var(--chart-1)' }}
              />
              <span className="truncate">{entry.name || 'Value'}</span>
            </span>
            <span className="font-semibold text-[var(--text-primary)] tabular-nums shrink-0">
              {entry.value}
              {valueSuffix}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ChartCardProps {
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function ChartCard({
  title,
  subtitle,
  rightSlot,
  children,
  className = '',
}: ChartCardProps) {
  return (
    <section
      className={`bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] shadow-warm-sm p-5 sm:p-6 space-y-4 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-sans text-[15.5px] font-semibold text-[var(--text-primary)] tracking-[-0.01em]">
            {title}
          </h2>
          {subtitle && (
            <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>
        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>
      {children}
    </section>
  );
}
