import React, { useState } from 'react';
import {
  Check,
  Layout,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Sparkles,
  Sun,
} from 'lucide-react';
import { OFFICIAL_PALETTES, PALETTE_MAP } from '../../../theme/palettes';
import type {
  AccentPalette,
  AppearanceMode,
  MotionPreference,
  TextScale,
} from '../../../types/personalisation';
import type { PortalNavLayout, PortalSidebarMode } from '../../navigation/PortalNavigationShell';
import { SegmentedControl } from '../SegmentedControl';
import { Switch } from '../Switch';
import { SettingsCard } from './SettingsShell';
import { isSoundCuesEnabled, playBotanicalDroplet, setSoundCuesEnabled } from '../../../utils/soundEffects';
import { usePersonalQuirks, type AvatarEmblem, type BannerMood } from '../../../utils/personalQuirks';

export interface AppearanceSettingsPanelProps {
  appearanceMode: AppearanceMode;
  accentPalette: AccentPalette;
  textScale: TextScale;
  motionPref: MotionPreference;
  fontFamily?: 'default' | 'sans' | 'dyslexia';
  layoutSize?: 'small' | 'medium' | 'large';
  navLayout?: PortalNavLayout;
  sidebarMode?: PortalSidebarMode;
  showExtendedTypography?: boolean;
  showNavigationControls?: boolean;
  onChangeAppearance: (mode: AppearanceMode, event?: React.MouseEvent<HTMLButtonElement>) => void;
  onChangePalette: (palette: AccentPalette, event?: React.MouseEvent<HTMLButtonElement>) => void;
  onChangeTextScale: (scale: TextScale) => void;
  onChangeMotion: (motion: MotionPreference) => void;
  onChangeFontFamily?: (font: 'default' | 'sans' | 'dyslexia') => void;
  onChangeLayoutSize?: (size: 'small' | 'medium' | 'large') => void;
  onChangeNavLayout?: (layout: PortalNavLayout) => void;
  onChangeSidebarMode?: (mode: PortalSidebarMode) => void;
  onRestoreDefaults?: () => void;
  footerAction?: React.ReactNode;
}

function PreferenceRow({
  title,
  description,
  control,
}: {
  title: string;
  description: string;
  control: React.ReactNode;
}) {
  return (
    <div className="py-3.5 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="min-w-0 space-y-0.5">
        <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
          {title}
        </span>
        <p className="text-[12px] text-[var(--text-secondary)] leading-snug">
          {description}
        </p>
      </div>
      <div className="shrink-0 self-start sm:self-center">{control}</div>
    </div>
  );
}

const TEXT_SCALE_LABEL: Record<TextScale, string> = {
  standard: 'Standard',
  large: 'Large',
  xlarge: 'Extra Large',
};

const FONT_LABEL: Record<'default' | 'sans' | 'dyslexia', string> = {
  default: 'Editorial',
  sans: 'Clean Sans',
  dyslexia: 'Dyslexia',
};

const MODE_LABEL: Record<AppearanceMode, string> = {
  light: 'Light',
  dark: 'Dark',
  system: 'System',
};

export function AppearanceSettingsPanel({
  appearanceMode,
  accentPalette,
  textScale,
  motionPref,
  fontFamily = 'default',
  layoutSize = 'medium',
  navLayout = 'vertical',
  sidebarMode = 'collapsible',
  showExtendedTypography = false,
  showNavigationControls = true,
  onChangeAppearance,
  onChangePalette,
  onChangeTextScale,
  onChangeMotion,
  onChangeFontFamily,
  onChangeLayoutSize,
  onChangeNavLayout,
  onChangeSidebarMode,
  onRestoreDefaults,
  footerAction,
}: AppearanceSettingsPanelProps) {
  const activePaletteDef = PALETTE_MAP[accentPalette] || OFFICIAL_PALETTES[0];
  const [soundCues, setSoundCues] = useState<boolean>(() => isSoundCuesEnabled());
  const [quirks, updateQuirks] = usePersonalQuirks();
  const previewPrimarySwatch = activePaletteDef.swatches[0];
  const previewDarkSwatch = activePaletteDef.darkChartSeries[0];

  const previewHeadingFontClass =
    fontFamily === 'default' ? 'font-serif' : 'font-sans';
  const previewLetterSpacingStyle: React.CSSProperties =
    fontFamily === 'dyslexia'
      ? { letterSpacing: '0.035em', wordSpacing: '0.1em' }
      : {};
  const previewScaleStyle: React.CSSProperties =
    textScale === 'xlarge'
      ? { fontSize: '1.08em' }
      : textScale === 'large'
      ? { fontSize: '1.04em' }
      : {};

  return (
    <div className="space-y-5">
      {/* Theme & Colour Palette */}
      <SettingsCard
        title="Theme & Colour Palette"
        description="Personalise light or dark appearance and select a calm botanical palette shared across every view."
        icon={<Palette className="w-4 h-4" aria-hidden="true" />}
        headerAction={
          onRestoreDefaults ? (
            <button
              type="button"
              onClick={onRestoreDefaults}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--primary)] hover:bg-[var(--surface-secondary)] transition-colors outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restore Defaults</span>
            </button>
          ) : undefined
        }
      >
        {/* Appearance Mode Cards + Live Studio Mini-Card Preview */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="block text-[12.5px] font-semibold text-[var(--text-primary)]">
              Appearance Mode
            </span>
            <span className="text-[11.5px] text-[var(--text-muted)]">
              Updates live across your workspace
            </span>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            {/* 3 Theme Mode Cards */}
            <div className="xl:col-span-7 grid grid-cols-3 gap-2.5">
              {(
                [
                  {
                    value: 'light',
                    label: 'Light',
                    icon: Sun,
                    previewBg: activePaletteDef.swatches[3] || '#F7F6F2',
                    previewCard: '#FFFFFF',
                    previewInk: previewPrimarySwatch,
                  },
                  {
                    value: 'dark',
                    label: 'Dark',
                    icon: Moon,
                    previewBg: '#0E1513',
                    previewCard: '#16201D',
                    previewInk: previewDarkSwatch,
                  },
                  {
                    value: 'system',
                    label: 'System',
                    icon: Monitor,
                    previewBg: `linear-gradient(135deg, ${activePaletteDef.swatches[3] || '#F7F6F2'} 50%, #0E1513 50%)`,
                    previewCard: '#FFFFFF',
                    previewInk: previewPrimarySwatch,
                  },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = appearanceMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={(e) => onChangeAppearance(opt.value, e)}
                    className={`p-3 rounded-2xl text-left transition-[border-color,background-color] duration-150 flex flex-col justify-between gap-2.5 outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer ${
                      active
                        ? 'border-2 border-[var(--primary)] bg-[var(--accent-wash)]'
                        : 'border-2 border-[var(--border-subtle)] bg-[var(--surface-tint)] hover:bg-[var(--surface-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div
                      aria-hidden="true"
                      className="h-12 rounded-xl border border-black/10 p-2 flex items-end justify-between overflow-hidden"
                      style={{ background: opt.previewBg }}
                    >
                      <span
                        className="w-9 h-3.5 rounded-md border border-black/10"
                        style={{ backgroundColor: opt.previewCard }}
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full shadow-xs"
                        style={{ backgroundColor: opt.previewInk }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
                        <Icon className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                        <span>{opt.label}</span>
                      </span>
                      {active && (
                        <span className="w-4 h-4 rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Live Studio Mini-Card Preview */}
            <div
              aria-label="Live appearance preview"
              className="xl:col-span-5 rounded-2xl p-3.5 bg-[var(--page-bg)] border border-[var(--border-hairline)] flex flex-col justify-between gap-2.5"
              style={previewLetterSpacingStyle}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  <Sparkles className="w-3 h-3 text-[var(--primary)]" aria-hidden="true" />
                  <span>Live Preview</span>
                </span>
                <span className="text-[10.5px] font-medium text-[var(--text-secondary)] truncate">
                  {activePaletteDef.name} · {MODE_LABEL[appearanceMode]}
                </span>
              </div>

              {/* Miniature MenoCare Clinical Card */}
              <div
                className="rounded-xl p-3 bg-[var(--card-bg)] border border-[var(--border-hairline)] shadow-warm-xs space-y-2"
                style={previewScaleStyle}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`${previewHeadingFontClass} text-[13px] font-semibold text-[var(--text-primary)] truncate`}
                  >
                    Daily Health Summary
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] shrink-0">
                    Steady
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-baseline gap-1">
                    <span className="font-sans text-[18px] font-semibold text-[var(--text-primary)] leading-none tabular-nums">
                      8.4
                    </span>
                    <span className="text-[10.5px] text-[var(--text-muted)] tabular-nums">/24</span>
                  </div>
                  <div className="flex-1 h-2 rounded-full bg-[var(--surface-secondary)] overflow-hidden p-[1.5px]">
                    <div className="h-full w-[68%] rounded-full mc-hatched-primary" />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px] text-[var(--text-muted)]">
                  <span className="px-1.5 py-0.5 rounded-md bg-[var(--surface-secondary)] text-[var(--text-secondary)] font-medium">
                    {TEXT_SCALE_LABEL[textScale]}
                  </span>
                  {showExtendedTypography && (
                    <span className="px-1.5 py-0.5 rounded-md bg-[var(--surface-secondary)] text-[var(--text-secondary)] font-medium">
                      {FONT_LABEL[fontFamily]}
                    </span>
                  )}
                  <span className="px-1.5 py-0.5 rounded-md bg-[var(--surface-secondary)] text-[var(--text-secondary)] font-medium">
                    {motionPref === 'reduced' ? 'Reduced motion' : 'Smooth motion'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 5 Official Botanical Palettes — Single 5-Column Desktop Row (Zero Blank 6th Slot) */}
        <div className="space-y-2.5 pt-4 border-t border-[var(--border-hairline)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
              Colour Palette
            </span>
            <span className="text-[11.5px] text-[var(--text-muted)]">
              8 curated themes · Light &amp; Dark calibrated
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {OFFICIAL_PALETTES.map((pal) => {
              const selected = accentPalette === pal.id;
              return (
                <button
                  key={pal.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={(e) => onChangePalette(pal.id, e)}
                  className={`p-3.5 rounded-2xl text-left transition-[border-color,background-color] duration-150 flex flex-col justify-between gap-3 min-h-[112px] outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer ${
                    selected
                      ? 'border-2 border-[var(--primary)] bg-[var(--accent-wash)]'
                      : 'border-2 border-[var(--border-subtle)] bg-[var(--surface-tint)] hover:bg-[var(--surface-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {/* Top Row: Overlapping Circular Colour Orbs + Animated Check Badge */}
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="flex items-center -space-x-1.5"
                      aria-label={`${pal.name} colour swatches`}
                    >
                      {pal.swatches.slice(0, 4).map((hex, idx) => (
                        <span
                          key={idx}
                          className="w-5 h-5 rounded-full ring-2 ring-[var(--card-bg)] border border-black/10 shrink-0"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>

                    <span
                      aria-hidden="true"
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-[transform,opacity,background-color] duration-200 ${
                        selected
                          ? 'bg-[var(--primary)] text-[var(--text-on-accent)] scale-100 opacity-100'
                          : 'scale-75 opacity-0'
                      }`}
                    >
                      <svg
                        viewBox="0 0 16 16"
                        fill="none"
                        className="w-3 h-3"
                      >
                        <path
                          d="M3.5 8.5L6.5 11.5L12.5 5"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className={selected ? 'mc-animate-check' : ''}
                        />
                      </svg>
                    </span>
                  </div>

                  {/* Crisp Title + Calm Description */}
                  <div className="space-y-1 min-w-0">
                    <span className="block text-[12.5px] font-semibold text-[var(--text-primary)] leading-snug">
                      {pal.name}
                    </span>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-snug line-clamp-2">
                      {pal.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Hairline-Divided Reading Comfort & Display Preferences (Apple/Linear Calm Rows) */}
        <div className="pt-4 border-t border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
          <PreferenceRow
            title="Text Size"
            description="Scale clinical copy and metrics for comfortable everyday reading."
            control={
              <SegmentedControl<TextScale>
                ariaLabel="Text size"
                size="sm"
                value={textScale}
                onChange={onChangeTextScale}
                options={[
                  { value: 'standard', label: 'Standard' },
                  { value: 'large', label: 'Large' },
                  { value: 'xlarge', label: 'Extra Large' },
                ]}
              />
            }
          />

          <PreferenceRow
            title="Motion & Transitions"
            description="Dial back motion and gentle card transitions across the workspace."
            control={
              <SegmentedControl<MotionPreference>
                ariaLabel="Motion and transitions"
                size="sm"
                value={motionPref}
                onChange={onChangeMotion}
                options={[
                  { value: 'standard', label: 'Standard' },
                  { value: 'reduced', label: 'Reduced Motion' },
                ]}
              />
            }
          />

          {showExtendedTypography && onChangeFontFamily && (
            <PreferenceRow
              title="Font Choice"
              description="Choose editorial headings, clean sans-serif, or dyslexia-friendly letter spacing."
              control={
                <SegmentedControl<'default' | 'sans' | 'dyslexia'>
                  ariaLabel="Font choice"
                  size="sm"
                  value={fontFamily}
                  onChange={onChangeFontFamily}
                  options={[
                    { value: 'default', label: 'Editorial' },
                    { value: 'sans', label: 'Clean Sans' },
                    { value: 'dyslexia', label: 'Dyslexia' },
                  ]}
                />
              }
            />
          )}

          {showExtendedTypography && onChangeLayoutSize && (
            <PreferenceRow
              title="Layout Spacing"
              description="Adjust canvas width and breathing room between clinical cards."
              control={
                <SegmentedControl<'small' | 'medium' | 'large'>
                  ariaLabel="Layout spacing"
                  size="sm"
                  value={layoutSize}
                  onChange={onChangeLayoutSize}
                  options={[
                    { value: 'small', label: 'Compact' },
                    { value: 'medium', label: 'Balanced' },
                    { value: 'large', label: 'Spacious' },
                  ]}
                />
              }
            />
          )}

          <PreferenceRow
            title="Gentle Sound Cues"
            description="Optional soft acoustic chime on goal completions (off by default)."
            control={
              <Switch
                checked={soundCues}
                onChange={(checked) => {
                  setSoundCues(checked);
                  setSoundCuesEnabled(checked);
                  if (checked) playBotanicalDroplet('tap');
                }}
                ariaLabel="Gentle sound cues"
              />
            }
          />

          <PreferenceRow
            title="Personal Avatar Emblem"
            description="Choose a botanical or celestial mark for your profile avatar."
            control={
              <SegmentedControl<AvatarEmblem>
                ariaLabel="Personal avatar emblem"
                size="sm"
                value={quirks.avatarEmblem}
                onChange={(avatarEmblem) => updateQuirks({ avatarEmblem })}
                options={[
                  { value: 'initials', label: 'Initials' },
                  { value: 'leaf', label: 'Leaf' },
                  { value: 'lotus', label: 'Lotus' },
                  { value: 'sun', label: 'Sun' },
                  { value: 'moon', label: 'Moon' },
                  { value: 'heart', label: 'Heart' },
                ]}
              />
            }
          />

          <PreferenceRow
            title="Workspace Cover Mood"
            description="Add a subtle editorial tint across the top of your overview."
            control={
              <SegmentedControl<BannerMood>
                ariaLabel="Workspace cover mood"
                size="sm"
                value={quirks.bannerMood}
                onChange={(bannerMood) => updateQuirks({ bannerMood })}
                options={[
                  { value: 'minimal', label: 'Minimal' },
                  { value: 'mist', label: 'Mist' },
                  { value: 'sand', label: 'Sand' },
                  { value: 'twilight', label: 'Twilight' },
                ]}
              />
            }
          />

          <PreferenceRow
            title="Preferred Greeting Name"
            description="How MenoCare addresses you in your workspace greeting."
            control={
              <input
                type="text"
                value={quirks.customGreetingName}
                onChange={(e) => updateQuirks({ customGreetingName: e.target.value })}
                placeholder="Optional salutation"
                maxLength={32}
                className="h-9 px-3 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none text-[12.5px] text-[var(--text-primary)] w-48"
              />
            }
          />

          <PreferenceRow
            title="Personal Sign-Off / Reminder Note"
            description="Optional note or clinical SOAP sign-off saved privately on this device."
            control={
              <input
                type="text"
                value={quirks.soapSignOff}
                onChange={(e) => updateQuirks({ soapSignOff: e.target.value })}
                placeholder="e.g., Dr. Sharma · Midlife Care"
                maxLength={60}
                className="h-9 px-3 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none text-[12.5px] text-[var(--text-primary)] w-56"
              />
            }
          />
        </div>

        {footerAction && (
          <div className="pt-3 border-t border-[var(--border-hairline)]">{footerAction}</div>
        )}
      </SettingsCard>

      {/* Workspace Navigation Card (Hairline-Divided Preference Rows) */}
      {showNavigationControls && onChangeNavLayout && onChangeSidebarMode && (
        <SettingsCard
          title="Workspace Navigation"
          description="Choose how desktop navigation sits around your workspace."
          icon={<Layout className="w-4 h-4" aria-hidden="true" />}
        >
          <div className="divide-y divide-[var(--border-hairline)]">
            <PreferenceRow
              title="Navigation Position"
              description="Keep navigation anchored in a floating left rail or a top horizontal bar."
              control={
                <SegmentedControl<PortalNavLayout>
                  ariaLabel="Navigation position"
                  size="sm"
                  value={navLayout}
                  onChange={onChangeNavLayout}
                  options={[
                    { value: 'vertical', label: 'Vertical Sidebar' },
                    { value: 'horizontal', label: 'Horizontal Bar' },
                  ]}
                />
              }
            />

            {navLayout === 'vertical' && (
              <PreferenceRow
                title="Sidebar Behaviour"
                description="Choose whether labels stay expanded, collapse on toggle, or remain compact."
                control={
                  <SegmentedControl<PortalSidebarMode>
                    ariaLabel="Sidebar behaviour"
                    size="sm"
                    value={sidebarMode}
                    onChange={onChangeSidebarMode}
                    options={[
                      { value: 'expanded', label: 'Expanded' },
                      { value: 'collapsible', label: 'Collapsible' },
                      { value: 'compact', label: 'Compact' },
                    ]}
                  />
                }
              />
            )}
          </div>
        </SettingsCard>
      )}
    </div>
  );
}
