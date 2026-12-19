/**
 * The shapes a check-in answer takes, in one place. The desktop form and the phone steps both
 * build their answers with these, so a rating tapped on a phone is saved exactly as it would
 * have been on a desktop.
 */

/** A 0-4 rating. A first rating above none starts at one episode unless a count already exists. */
export function nextLikertAnswer(previous: any, level: number) {
  const base = typeof previous === 'object' && previous !== null ? previous : {};
  return {
    ...base,
    intensity: level,
    frequency_count:
      typeof previous === 'object' && previous !== null && previous.frequency_count !== undefined ? previous.frequency_count : level > 0 ? 1 : 0,
  };
}

export function steppedFrequencyAnswer(previous: any, delta: number) {
  return { ...previous, frequency_count: Math.max(0, (previous?.frequency_count || 0) + delta) };
}

export function nextBleedingAnswer(status: string) {
  return { bleeding_status: status, intensity: 0 };
}

export function nextChoiceAnswer(option: string) {
  return { text_response: option, intensity: 0 };
}

export function nextTextAnswer(text: string) {
  return { text_response: text, intensity: 0 };
}
