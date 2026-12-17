import { useCallback, useEffect, useState } from 'react';

export type AvatarEmblem = 'initials' | 'leaf' | 'lotus' | 'sun' | 'moon' | 'heart';
export type BannerMood = 'minimal' | 'mist' | 'sand' | 'twilight';

export interface PersonalQuirksState {
  avatarEmblem: AvatarEmblem;
  bannerMood: BannerMood;
  customGreetingName: string;
  intentionOrMotto: string;
  scratchpadNote: string;
  soapSignOff: string;
}

export const DEFAULT_PERSONAL_QUIRKS: PersonalQuirksState = {
  avatarEmblem: 'initials',
  bannerMood: 'minimal',
  customGreetingName: '',
  intentionOrMotto: '',
  scratchpadNote: '',
  soapSignOff: '',
};

const QUIRKS_EVENT = 'menocare:quirks-updated';

export function getActiveQuirksUserKey(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    const raw = localStorage.getItem('menocare_user');
    if (raw) {
      const parsed = JSON.parse(raw);
      const id = parsed?.id || parsed?.user_id || parsed?.profile_id || parsed?.email;
      if (id) return String(id);
    }
  } catch {
    // ignore
  }
  return 'default';
}

export function readPersonalQuirks(userKey?: string): PersonalQuirksState {
  if (typeof window === 'undefined') return DEFAULT_PERSONAL_QUIRKS;
  const key = `menocare_personal_quirks_${userKey || getActiveQuirksUserKey()}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return DEFAULT_PERSONAL_QUIRKS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PERSONAL_QUIRKS,
      ...(parsed && typeof parsed === 'object' ? parsed : {}),
    };
  } catch {
    return DEFAULT_PERSONAL_QUIRKS;
  }
}

export function writePersonalQuirks(
  patch: Partial<PersonalQuirksState>,
  userKey?: string
): PersonalQuirksState {
  const resolvedKey = userKey || getActiveQuirksUserKey();
  const next: PersonalQuirksState = {
    ...readPersonalQuirks(resolvedKey),
    ...patch,
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(`menocare_personal_quirks_${resolvedKey}`, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(QUIRKS_EVENT, { detail: { userKey: resolvedKey, next } }));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export function usePersonalQuirks(userKey?: string): [
  PersonalQuirksState,
  (patch: Partial<PersonalQuirksState>) => void
] {
  const resolvedKey = userKey || getActiveQuirksUserKey();
  const [state, setState] = useState<PersonalQuirksState>(() => readPersonalQuirks(resolvedKey));

  useEffect(() => {
    setState(readPersonalQuirks(resolvedKey));
    const onUpdate = () => {
      setState(readPersonalQuirks(resolvedKey));
    };
    window.addEventListener(QUIRKS_EVENT, onUpdate);
    return () => window.removeEventListener(QUIRKS_EVENT, onUpdate);
  }, [resolvedKey]);

  const update = useCallback(
    (patch: Partial<PersonalQuirksState>) => {
      const next = writePersonalQuirks(patch, resolvedKey);
      setState(next);
    },
    [resolvedKey]
  );

  return [state, update];
}
