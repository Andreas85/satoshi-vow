export const TITLE_MAX_CHARS = 80;

const LINE_BREAK = /[\n\r\u2028\u2029]/;

/** True when `value` is a valid SV1 habit title: trimmed, 1–80 chars, no line breaks. */
export function isHabitTitle(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value !== value.trim()) return false;
  if (value.length < 1 || value.length > TITLE_MAX_CHARS) return false;
  return !LINE_BREAK.test(value);
}

/**
 * Display title for a habit or entry.
 * Uses the current title when present; otherwise the first sentence of the rule,
 * truncated to about 80 characters.
 */
export function habitDisplayTitle(title: string | null | undefined, rule: string): string {
  if (typeof title === "string" && title.trim().length > 0) return title.trim();
  return fallbackTitleFromRule(rule);
}

export function fallbackTitleFromRule(rule: string, max = TITLE_MAX_CHARS): string {
  const sentence = firstSentence(rule);
  if (sentence.length <= max) return sentence;
  const sliced = sentence.slice(0, max - 1).trimEnd();
  return `${sliced}…`;
}

export function firstSentence(rule: string): string {
  const text = rule.trim();
  if (!text) return "";
  const match = text.match(/^[\s\S]+?[.!?](?=\s|$)/);
  if (match) return match[0].trim();
  const line = text.split(/\n/, 1)[0]?.trim() ?? "";
  return line || text;
}
