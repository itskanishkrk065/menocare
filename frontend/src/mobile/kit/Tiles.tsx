import React from 'react';
import { ArrowDownRight, ArrowUpRight, ChevronRight, Minus, type LucideIcon } from 'lucide-react';
import { Ring } from '../controls';
import { LEVEL_COLOR } from './Gauge';
import type { Level } from './state';
import './kit.css';

export type Tint = 'sage' | 'teal' | 'sand' | 'rose' | 'blush';

const TINT = (tint: Tint) =>
  ({ '--mc-kit-tint': `var(--mc-kit-${tint}-fill)`, '--mc-kit-ink': `var(--mc-kit-${tint}-ink)` }) as React.CSSProperties;

/** A twelve-column bento on wide screens, a single column on a phone. Cells never stretch to match neighbours. */
export const Bento: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`mc-kit-bento ${className}`}>{children}</div>
);
export const Cell: React.FC<{ children: React.ReactNode; span?: 4 | 5 | 6 | 7 | 8 | 12; className?: string }> = ({ children, span, className = '' }) => (
  <div className={`${span ? `mc-kit-span-${span}` : ''} mc-kit-stack ${className}`.trim()}>{children}</div>
);

/** Sentence case, never an eyebrow: the title carries its own weight. */
export const SectionTitle: React.FC<{ children: React.ReactNode; action?: React.ReactNode }> = ({ children, action }) => (
  <div className="flex items-baseline justify-between gap-3">
    <h2 className="mc-kit-section">{children}</h2>
    {action}
  </div>
);

/** The one visual a screen is about. Tinted by the area it belongs to. */
export const HeroCard: React.FC<{
  tint?: Tint;
  onClick?: () => void;
  label?: string;
  children: React.ReactNode;
  className?: string;
}> = ({ tint = 'sage', onClick, label, children, className = '' }) =>
  onClick ? (
    <button type="button" className={`mc-kit-hero mc-kit-hero--tap ${className}`} style={TINT(tint)} onClick={onClick} aria-label={label}>
      {children}
    </button>
  ) : (
    <div className={`mc-kit-hero ${className}`} style={TINT(tint)} role={label ? 'group' : undefined} aria-label={label}>
      {children}
    </div>
  );

/** A half-width pastel tile: one big value, one small visual, two or three words. */
export const StatTile: React.FC<{
  tint: Tint;
  label: string;
  summary: string;
  onClick?: () => void;
  children: React.ReactNode;
}> = ({ tint, label, summary, onClick, children }) =>
  onClick ? (
    <button type="button" className="mc-kit-tile" style={TINT(tint)} onClick={onClick} aria-label={summary}>
      {children}
      <span className="mc-kit-tile__label">{label}</span>
    </button>
  ) : (
    <div className="mc-kit-tile" style={TINT(tint)} role="img" aria-label={summary}>
      {children}
      <span className="mc-kit-tile__label">{label}</span>
    </div>
  );

export const Button: React.FC<{
  children: React.ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'quiet';
  block?: boolean;
  icon?: LucideIcon;
  type?: 'button' | 'submit';
  ariaLabel?: string;
  className?: string;
}> = ({ children, onClick, variant = 'primary', block, icon: Icon, type = 'button', ariaLabel, className = '' }) => (
  <button
    type={type}
    className={`mc-kit-btn mc-kit-btn--${variant}${block ? ' mc-kit-btn--block' : ''} ${className}`}
    onClick={onClick}
    aria-label={ariaLabel}
  >
    {Icon ? <Icon className="w-[20px] h-[20px]" aria-hidden="true" strokeWidth={2.4} /> : null}
    {children}
  </button>
);

/** An icon control that says what it is, in words a person can see as well as a name a screen reader hears. */
export const IconLabelButton: React.FC<{
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  active?: boolean;
  pressed?: boolean | 'mixed';
}> = ({ icon: Icon, label, onClick, active, pressed }) => (
  <button
    type="button"
    className="mc-kit-iconbtn"
    title={label}
    aria-label={label}
    data-active={active ? 'true' : undefined}
    aria-pressed={pressed}
    onClick={onClick}
  >
    <Icon className="w-[20px] h-[20px]" aria-hidden="true" strokeWidth={2.2} />
    <span>{label}</span>
  </button>
);

export const Chip: React.FC<{ children: React.ReactNode; tone?: Level | 'neutral'; icon?: LucideIcon; className?: string }> = ({
  children,
  tone = 'neutral',
  icon: Icon,
  className = '',
}) => (
  <span
    className={`mc-kit-chip ${className}`}
    style={
      tone === 'neutral'
        ? { background: 'var(--surface-secondary, #eff2f0)', color: 'var(--text-secondary)' }
        : { background: `color-mix(in srgb, ${LEVEL_COLOR[tone]} 18%, var(--card-bg))`, color: LEVEL_COLOR[tone] }
    }
  >
    {Icon ? <Icon className="w-[14px] h-[14px]" aria-hidden="true" strokeWidth={3} /> : null}
    {children}
  </span>
);

/** A slim notice: icon, a few words, a way into the details. */
export const Banner: React.FC<{
  icon: LucideIcon;
  title: string;
  onClick?: () => void;
  tint?: Tint;
  chevron?: boolean;
}> = ({ icon: Icon, title, onClick, tint = 'sand', chevron = true }) => (
  <button type="button" className="mc-kit-banner" style={TINT(tint)} onClick={onClick} aria-label={title}>
    <Icon className="w-[20px] h-[20px] shrink-0" aria-hidden="true" strokeWidth={2.4} />
    <span className="mc-kit-banner__title">{title}</span>
    {chevron ? <ChevronRight className="w-[18px] h-[18px] shrink-0" aria-hidden="true" /> : null}
  </button>
);

/** When there is nothing to review: one calm row, not an empty card. */
export const EmptyStateRow: React.FC<{ icon: LucideIcon; children: React.ReactNode }> = ({ icon: Icon, children }) => (
  <div className="mc-kit-clear" role="status">
    <Icon className="w-[20px] h-[20px] shrink-0" aria-hidden="true" strokeWidth={2.4} />
    <span>{children}</span>
  </div>
);

export const GROUP_COLOR: Record<string, string> = {
  Vasomotor: 'var(--blush-strong, #bd6f60)',
  Sleep: 'var(--lavender-strong, #654b7c)',
  'Mood & Mind': 'var(--butter-strong, #a9832c)',
  'Physical & Other': 'var(--powder-blue-strong, #2f5f8a)',
};

/** One symptom: its icon in its group colour, its name, a bar out of 4, the value, and which way it is moving. */
export const SymptomBar: React.FC<{
  name: string;
  value: number;
  max?: number;
  group: string;
  direction?: string | null;
  icon?: LucideIcon;
  onClick?: () => void;
  summary: string;
}> = ({ name, value, max = 4, group, direction, icon: Icon, onClick, summary }) => {
  const color = GROUP_COLOR[group] ?? GROUP_COLOR['Physical & Other'];
  const Glyph = direction === 'improving' ? ArrowDownRight : direction === 'worsening' ? ArrowUpRight : Minus;
  const moving = direction === 'improving' || direction === 'worsening';
  return (
    <button type="button" className="mc-kit-symptom" onClick={onClick} aria-label={summary} style={{ ['--group-color' as string]: color }}>
      <span className="mc-kit-symptom__glyph" aria-hidden="true">
        {Icon ? <Icon className="w-[16px] h-[16px]" strokeWidth={2.4} /> : <span className="w-2 h-2 rounded-full" style={{ background: color }} />}
      </span>
      <span className="min-w-0">
        <span className="mc-kit-symptom__name">{name}</span>
        <span className="mc-kit-symptom__track" aria-hidden="true">
          <span className="mc-kit-symptom__fill" style={{ width: `${Math.max(0, Math.min(1, value / max)) * 100}%` }} />
        </span>
      </span>
      <span className="mc-kit-symptom__value">{Math.round(value * 10) / 10}</span>
      <Glyph
        className="w-[18px] h-[18px]"
        strokeWidth={2.6}
        aria-hidden="true"
        style={{ color: moving ? (direction === 'improving' ? 'var(--status-success, #2f7d5b)' : LEVEL_COLOR.higher) : 'var(--text-muted)' }}
      />
    </button>
  );
};

export { Ring };
