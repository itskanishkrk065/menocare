/**
 * Phase 6: Centralised, calm, respectful patient-facing microcopy & personal touches.
 * Warm, reassuring, honest about uncertainty, and free of guilt or streak pressure.
 */

const PLACEHOLDER_NAMES = new Set([
  'patient',
  'test',
  'test patient',
  'demo',
  'demo patient',
  'user',
  'anonymous',
]);

export function sanitizeDisplayName(raw?: string | null): string {
  const cleaned = (raw || '').trim();
  if (!cleaned || PLACEHOLDER_NAMES.has(cleaned.toLowerCase())) return '';
  return cleaned;
}

export function getContextualGreeting(
  preferredOrFullName?: string | null,
  hour: number = new Date().getHours()
): string {
  const base =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const name = sanitizeDisplayName(preferredOrFullName);
  return name ? `${base}, ${name}.` : `${base}.`;
}

const SECONDARY_GREETINGS_UNLOGGED = [
  "Whenever you're ready, you can complete today's check-in.",
  'Your health space is ready whenever you are.',
  "Ready for today's check-in?",
];

const SECONDARY_GREETINGS_LOGGED = [
  'Your health history is growing over time.',
  'Everything you record is here whenever you want to revisit it.',
];

export function getSecondaryGreeting(
  hasCheckedInToday: boolean,
  dayOfMonth: number = new Date().getDate()
): string {
  const pool = hasCheckedInToday
    ? SECONDARY_GREETINGS_LOGGED
    : SECONDARY_GREETINGS_UNLOGGED;
  return pool[dayOfMonth % pool.length];
}

export const CHECKIN_ACKNOWLEDGEMENTS = [
  'Thank you for checking in.',
  'Your entry has been saved.',
  'Another day of understanding your health a little better.',
  'Your health history is growing, one check-in at a time.',
];

export function pickCheckInAcknowledgement(seed: number = Date.now()): string {
  return CHECKIN_ACKNOWLEDGEMENTS[Math.abs(seed) % CHECKIN_ACKNOWLEDGEMENTS.length];
}

export const EMPTY_STATES = {
  sleep: 'Your sleep history will appear here as you record your daily check-ins.',
  journey:
    'Your journey is just beginning. Your health history will take shape as you use MenoCare.',
  savedInsights:
    'Save an observation or resource to find it here whenever you need it.',
  journal:
    'Sometimes a small observation is worth remembering. Write it down here whenever you like.',
  doctorQuestions:
    "Have something you'd like to discuss? Add a question here so you remember it during your next consultation.",
  medications: "You haven't added medication information yet.",
  milestones: 'Your milestones will appear here as you build your health history.',
} as const;

export const FEEDBACK_COPY = {
  saved: 'Changes saved.',
  preferencesUpdated: 'Your preferences have been updated.',
  preferencesRestored: 'Your default dashboard has been restored.',
  noteSaved: 'Your note has been saved.',
  bookmarkAdded: 'Added to your saved insights.',
  bookmarkRemoved: 'Removed from your saved insights.',
  questionAdded: 'Question saved for your next consultation.',
  prepReady: 'Your appointment summary is ready to review.',
} as const;

export function toFriendlyErrorMessage(
  err: unknown,
  fallback: string = 'Something did not go through just now. Please try again in a moment.'
): string {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!msg) return fallback;
  const lower = msg.toLowerCase();
  if (
    lower.includes('internal server error') ||
    lower.includes('status 500') ||
    lower.includes('traceback') ||
    lower.includes('sqlalchemy')
  ) {
    return fallback;
  }
  return msg;
}

export interface ReturnContextInput {
  latestRecordedDate?: string | null;
  todayIso?: string;
  upcomingAppointmentDate?: string | null;
  unansweredQuestionsCount?: number;
}

export function buildReturnContextMessage(ctx: ReturnContextInput): string | null {
  if (ctx.upcomingAppointmentDate) {
    return `You have an upcoming visit on ${ctx.upcomingAppointmentDate}.`;
  }
  if ((ctx.unansweredQuestionsCount || 0) > 0) {
    const n = ctx.unansweredQuestionsCount!;
    return `You have ${n} unanswered ${n === 1 ? 'question' : 'questions'} saved for your next consultation.`;
  }
  if (ctx.latestRecordedDate && ctx.todayIso && ctx.latestRecordedDate < ctx.todayIso) {
    return `Welcome back. Your last recorded check-in was on ${ctx.latestRecordedDate}.`;
  }
  return null;
}

const SEEN_MILESTONES_PREFIX = 'menocare_seen_milestones_v1_';

export function getUnseenMilestone(
  userId: string,
  milestones: { milestone_key: string; title: string; description: string }[]
): { milestone_key: string; title: string; description: string } | null {
  if (!milestones || milestones.length === 0) return null;
  try {
    const raw = localStorage.getItem(`${SEEN_MILESTONES_PREFIX}${userId}`);
    const seen: string[] = raw ? JSON.parse(raw) : [];
    const seenSet = new Set(seen);
    return milestones.find((m) => !seenSet.has(m.milestone_key)) || null;
  } catch {
    return null;
  }
}

export function markMilestoneSeen(userId: string, milestoneKey: string): void {
  try {
    const raw = localStorage.getItem(`${SEEN_MILESTONES_PREFIX}${userId}`);
    const seen: string[] = raw ? JSON.parse(raw) : [];
    if (!seen.includes(milestoneKey)) {
      seen.push(milestoneKey);
      localStorage.setItem(`${SEEN_MILESTONES_PREFIX}${userId}`, JSON.stringify(seen));
    }
  } catch {
    // ignore storage errors
  }
}
