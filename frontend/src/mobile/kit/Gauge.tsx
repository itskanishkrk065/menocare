import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useMotionReduced } from '../../components/shared/motion/MotionPrimitives';
import { ENGINE_THRESHOLDS, type Level } from './state';
import './kit.css';

export const LEVEL_COLOR: Record<Level, string> = {
  mild: 'var(--mc-kit-level-mild)',
  moderate: 'var(--mc-kit-level-moderate)',
  higher: 'var(--mc-kit-level-higher)',
};

/** A half-circle from `from` to `to` on a 0..max scale, drawn left to right. */
function arc(from: number, to: number, max: number, radius = 84): string {
  const point = (value: number) => {
    const angle = Math.PI * (1 - Math.min(Math.max(value, 0), max) / max);
    return [100 + radius * Math.cos(angle), 100 - radius * Math.sin(angle)] as const;
  };
  const [x0, y0] = point(from);
  const [x1, y1] = point(to);
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${radius} ${radius} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

function arcPoint(value: number, max: number, radius = 84): [number, number] {
  const angle = Math.PI * (1 - Math.min(Math.max(value, 0), max) / max);
  return [100 + radius * Math.cos(angle), 100 - radius * Math.sin(angle)];
}

/** Counts from the previous value to the new one, once; still under "reduce motion". */
export function useCountUp(target: number, duration = 600): number {
  const reduced = useMotionReduced();
  const [value, setValue] = useState<number>(() => (reduced ? target : 0));
  const fromRef = useRef(0);
  useEffect(() => {
    if (reduced) {
      setValue(target);
      fromRef.current = target;
      return;
    }
    let frame = 0;
    const start = performance.now();
    const from = fromRef.current;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = from + (target - from) * eased;
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
      else fromRef.current = target;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration, reduced]);
  return value;
}

/**
 * The symptom score as a half-circle gauge on the 0-24 scale.
 *
 * The three bands follow the engine's own thresholds (mild below 9, moderate 9 to 15, higher from
 * 15), so the colour under the marker always agrees with the engine's level word. A sweep runs
 * once when the value appears. Without a score, the gauge is an empty dotted outline.
 */
export const ScoreGauge: React.FC<{
  score?: number | null;
  max?: number;
  level?: Level;
  /** What a screen reader says, for example "Symptom score 6.8 of 24, mild, lower than last month". */
  summary: string;
  size?: number;
}> = ({ score, max = 24, level, summary, size = 200 }) => {
  const reduced = useMotionReduced();
  const shown = useCountUp(typeof score === 'number' ? score : 0);
  const hasScore = typeof score === 'number' && Number.isFinite(score);
  const fraction = hasScore ? Math.min(1, Math.max(0, score / max)) : 0;
  const [mx, my] = arcPoint(hasScore ? score : 0, max);
  const stroke = 13;
  const band = (from: number, to: number, color: string) => (
    <path d={arc(from, to, max)} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="butt" opacity={hasScore ? 0.34 : 0} />
  );

  return (
    <div className={`mc-kit-gauge${hasScore ? '' : ' mc-kit-gauge--empty'}`} style={{ width: size }} role="img" aria-label={summary}>
      <svg viewBox="0 0 200 112" aria-hidden="true">
        {band(0.2, ENGINE_THRESHOLDS.moderate - 0.2, LEVEL_COLOR.mild)}
        {band(ENGINE_THRESHOLDS.moderate + 0.2, ENGINE_THRESHOLDS.high - 0.2, LEVEL_COLOR.moderate)}
        {band(ENGINE_THRESHOLDS.high + 0.2, max - 0.2, LEVEL_COLOR.higher)}
        {!hasScore && <path d={arc(0.4, max - 0.4, max)} fill="none" strokeWidth={stroke} strokeLinecap="round" opacity={0.7} />}
        {hasScore && (
          <motion.path
            d={arc(0, score, max)}
            fill="none"
            stroke={LEVEL_COLOR[level ?? 'mild']}
            strokeWidth={stroke}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray="100"
            initial={reduced ? false : { strokeDashoffset: 100 }}
            animate={{ strokeDashoffset: 100 - fraction * 100 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
        {hasScore && <circle cx={mx} cy={my} r={5} fill="var(--text-primary)" stroke="var(--card-bg)" strokeWidth={2} />}
      </svg>
      <div className="mc-kit-gauge__number" aria-hidden="true">
        {hasScore ? (
          <>
            <span className="mc-kit-gauge__value">{shown.toFixed(1)}</span>
            <span className="mc-kit-gauge__of">of {max}</span>
          </>
        ) : (
          <span className="mc-kit-gauge__of">0 to {max}</span>
        )}
      </div>
    </div>
  );
};
