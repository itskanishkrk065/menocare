/**
 * Which parts of the unified clinical engine the website may show right now.
 *
 * The list comes from GET /features, which the developer console controls. If it cannot be
 * loaded, nothing engine-made is shown, so the website falls back to exactly its old self.
 */
import { useEffect, useState } from 'react';
import { API_BASE } from './api/config';

export type PanelKey = 'patient_note' | 'patient_outlook' | 'doctor_evidence';

export interface EngineFeatures {
  engine: boolean;
  panels: Record<PanelKey, boolean>;
  forecast: boolean;
  stage: boolean;
  triage_mode: 'off' | 'shadow' | 'on' | string;
  question_ranking: boolean;
}

const EVERYTHING_OFF: EngineFeatures = {
  engine: false,
  panels: { patient_note: false, patient_outlook: false, doctor_evidence: false },
  forecast: false,
  stage: false,
  triage_mode: 'off',
  question_ranking: false,
};

const REFRESH_AFTER_MS = 30000;
let cached: { at: number; value: EngineFeatures } | null = null;
let inFlight: Promise<EngineFeatures> | null = null;

function normalize(raw: any): EngineFeatures {
  if (!raw || typeof raw !== 'object') return EVERYTHING_OFF;
  const panels = raw.panels || {};
  return {
    engine: raw.engine === true,
    panels: {
      patient_note: raw.engine === true && panels.patient_note === true,
      patient_outlook: raw.engine === true && panels.patient_outlook === true,
      doctor_evidence: raw.engine === true && panels.doctor_evidence === true,
    },
    forecast: raw.forecast === true,
    stage: raw.stage === true,
    triage_mode: typeof raw.triage_mode === 'string' ? raw.triage_mode : 'off',
    question_ranking: raw.question_ranking === true,
  };
}

export function loadFeatures(): Promise<EngineFeatures> {
  if (cached && Date.now() - cached.at < REFRESH_AFTER_MS) return Promise.resolve(cached.value);
  if (inFlight) return inFlight;
  inFlight = fetch(`${API_BASE}/features`)
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`features: ${response.status}`))))
    .then((raw) => normalize(raw))
    .catch(() => EVERYTHING_OFF)
    .then((value) => {
      cached = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** True while the engine (and, for a panel key, that panel) is switched on. Starts false. */
export function useEngineFeature(key?: PanelKey): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    loadFeatures().then((features) => {
      if (!alive) return;
      setOn(key ? features.engine && features.panels[key] : features.engine);
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return on;
}
