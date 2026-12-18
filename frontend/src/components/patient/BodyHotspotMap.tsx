import React, { useMemo, useState } from 'react';
import { Flame, Moon, Sparkles, Droplet, Activity } from 'lucide-react';

interface BodyHotspotMapProps {
  onSelectSymptom?: (symptomCode: string) => void;
  onOpenCheckIn?: () => void;
  history?: any[];
}

interface Hotspot {
  id: string;
  /** Short, clean label that never truncates on 360px/390px screens. */
  name: string;
  /** Clinical code the "View Trend" action drills into. */
  symptomCode: string;
  symptoms: string[];
  summary: string;
  icon: any;
  badgeBg: string;
}

const HOTSPOTS: Hotspot[] = [
  {
    id: 'head',
    name: 'Head & Sleep',
    symptomCode: 'SL_SQ',
    symptoms: ['Brain fog', 'Headaches', 'Light sleep'],
    summary: 'Estrogen shifts can affect sleep cycles and focus.',
    icon: Moon,
    badgeBg: 'bg-[var(--lavender-fill)] text-[var(--lavender-text)]',
  },
  {
    id: 'chest',
    name: 'Hot Flashes',
    symptomCode: 'VM_HF',
    symptoms: ['Hot flashes', 'Heart racing', 'Night sweats'],
    summary: 'Hormone fluctuations can trigger sudden warmth.',
    icon: Flame,
    badgeBg: 'bg-[var(--blush-fill)] text-[var(--blush-text)]',
  },
  {
    id: 'pelvis',
    name: 'Period & Pelvic',
    // Bleeding / cycle status — deliberately NOT VM_NS (Night Sweats)
    symptomCode: 'CORE_BL_STAT',
    symptoms: ['Cycle changes', 'Cramps', 'Dryness'],
    summary: 'Changing hormone levels alter cycle timing and tissue comfort.',
    icon: Droplet,
    badgeBg: 'bg-[var(--sage-fill)] text-[var(--sage-text)]',
  },
  {
    id: 'joints',
    name: 'Joints & Energy',
    symptomCode: 'PH_FT',
    symptoms: ['Morning stiffness', 'Achy joints', 'Low energy'],
    summary: 'Lower estrogen can temporarily increase joint stiffness.',
    icon: Sparkles,
    badgeBg: 'bg-[var(--butter-fill)] text-[var(--butter-text)]',
  },
];

const REGION_CODES: Record<string, string[]> = {
  head: ['SL_SQ', 'CORE_SL_DIS', 'PS_MD', 'CORE_PS_MOOD', 'MD_MS', 'ROT_COG_FOG', 'ROT_COG_MEM', 'ROT_NEU_HA', 'ROT_SL_EMA'],
  chest: ['VM_HF', 'CORE_VM_HF', 'VM_NS', 'CORE_VM_NS', 'PS_AX', 'CORE_PS_ANX', 'MD_AN', 'ROT_CAR_PAL'],
  pelvis: ['CORE_BL_STAT', 'ROT_URO_DRY', 'ROT_URO_URG', 'ROT_URO_PAIN', 'ROT_MSK_BCK'],
  joints: ['PH_FT', 'CORE_PH_FAT', 'SO_FT', 'ROT_MSK_JNT', 'ROT_MSK_BCK'],
};

export const BodyHotspotMap: React.FC<BodyHotspotMapProps> = ({
  onSelectSymptom,
  onOpenCheckIn,
  history = [],
}) => {
  const [activeId, setActiveId] = useState<string>('chest');

  const countsById = useMemo(() => {
    const recent = (history || []).slice(0, 30);
    const counts: Record<string, number> = {};
    for (const spot of HOTSPOTS) {
      const codes = REGION_CODES[spot.id] || [spot.symptomCode];
      counts[spot.id] = recent.filter((h) => {
        if (spot.id === 'pelvis') {
          const hasBleed = h.bleeding?.status && h.bleeding.status !== 'none';
          const hasPain = (h.bleeding?.pelvic_pain_intensity || 0) > 0;
          if (hasBleed || hasPain) return true;
        }
        if (h.responses && !Array.isArray(h.responses) && typeof h.responses === 'object') {
          return codes.some((c) => (h.responses[c]?.intensity || 0) > 0);
        }
        if (Array.isArray(h.responses)) {
          return h.responses.some((r: any) => codes.includes(r.question_code) && (r.intensity || 0) > 0);
        }
        return false;
      }).length;
    }
    return { counts, totalDays: recent.length };
  }, [history]);

  const activeHotspot = HOTSPOTS.find((h) => h.id === activeId) || HOTSPOTS[1];
  const activeCount = countsById.counts[activeHotspot.id] || 0;

  return (
    <div className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] shadow-warm-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="text-base font-serif font-semibold text-[var(--text-primary)] flex items-center gap-2">
          <Activity className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
          <span>Where You Feel Symptoms</span>
        </h3>
        <span className="text-[11px] text-[var(--text-secondary)]">Last 30 logs</span>
      </div>

      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Symptom body regions">
        {HOTSPOTS.map((spot) => {
          const Icon = spot.icon;
          const selected = spot.id === activeHotspot.id;
          const cnt = countsById.counts[spot.id] || 0;
          return (
            <button
              key={spot.id}
              type="button"
              onClick={() => setActiveId(spot.id)}
              aria-pressed={selected}
              className={`mc-press min-h-[64px] min-w-0 p-3 rounded-xl border text-left transition-colors flex flex-col items-start gap-1.5 cursor-pointer ${
                selected
                  ? 'bg-[var(--sage-fill)] border-[var(--primary)] text-[var(--text-primary)]'
                  : 'bg-[var(--page-bg)] border-[var(--card-border)] text-[var(--text-secondary)] hover:border-[var(--primary)]'
              }`}
            >
              <span className="flex items-start gap-2 min-w-0 w-full">
                <Icon
                  className="w-4 h-4 shrink-0 text-[var(--primary)] mt-px"
                  aria-hidden="true"
                />
                <span className="min-w-0 text-xs font-semibold text-[var(--text-primary)] whitespace-normal leading-tight break-words">
                  {spot.name}
                </span>
              </span>
              <span className="text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]">
                {cnt} {cnt === 1 ? 'day' : 'days'}
              </span>
            </button>
          );
        })}
      </div>

      <div className="p-3.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${activeHotspot.badgeBg}`}>
            {activeHotspot.name}
          </span>
          <span className="text-xs font-semibold text-[var(--text-primary)] tabular-nums">
            {countsById.totalDays > 0
              ? `${activeCount} of ${countsById.totalDays} days`
              : 'No logs yet'}
          </span>
        </div>

        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{activeHotspot.summary}</p>

        <div className="flex flex-wrap gap-1.5">
          {activeHotspot.symptoms.map((s) => (
            <span
              key={s}
              className="px-2 py-0.5 rounded-md bg-[var(--card-bg)] border border-[var(--card-border)] text-[11px] text-[var(--text-primary)]"
            >
              {s}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {onSelectSymptom && (
            <button
              type="button"
              onClick={() => onSelectSymptom(activeHotspot.symptomCode)}
              className="mc-press min-h-[40px] px-3 py-2 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--sage-fill)] transition-colors cursor-pointer"
            >
              View Trend
            </button>
          )}
          {onOpenCheckIn && (
            <button
              type="button"
              onClick={onOpenCheckIn}
              className="mc-press min-h-[40px] px-3 py-2 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold transition-colors cursor-pointer"
            >
              Log Today
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
