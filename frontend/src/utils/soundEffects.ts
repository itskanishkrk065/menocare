/**
 * Zero-asset synthesized Web Audio API tactile micro-chimes (opt-in only).
 * Default is OFF; users can enable "Gentle sound cues" in Settings -> Appearance.
 */

const SOUND_PREF_KEY = 'menocare_sound_cues';

let audioCtx: AudioContext | null = null;

export function isSoundCuesEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(SOUND_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSoundCuesEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function playBotanicalDroplet(kind: 'tap' | 'celebrate' = 'tap'): void {
  if (!isSoundCuesEnabled() || typeof window === 'undefined') return;
  const root = document.documentElement;
  if (
    root.getAttribute('data-motion') === 'reduced' ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }

    const now = audioCtx.currentTime;
    const notes = kind === 'celebrate' ? [523.25, 659.25, 783.99] : [587.33];
    notes.forEach((freq, idx) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      const start = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(kind === 'celebrate' ? 0.045 : 0.03, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.085);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(start);
      osc.stop(start + 0.09);
    });
  } catch {
    // Ignore audio context restrictions
  }
}
