/** Timing only. The portal owns event selection, alert settings, and dismissal. */
export type CalendarReminder = { start: number; minutes: number };

export function readReminder(value: unknown): CalendarReminder | null | undefined {
  if (value === null) return null;
  if (!value || typeof value !== 'object') return undefined;
  const { start, minutes } = value as CalendarReminder;
  if (!Number.isSafeInteger(start) || start <= 0 || ![1, 2, 3, 5, 10, 15].includes(minutes)) return undefined;
  return { start, minutes };
}

export function badgeAt(reminder: CalendarReminder | null, now: number) {
  if (!reminder || now >= reminder.start) return { text: '', next: null };
  const opens = reminder.start - reminder.minutes * 60000;
  if (now < opens) return { text: '', next: opens };
  const remaining = Math.ceil((reminder.start - now) / 60000);
  return { text: String(remaining), next: reminder.start - (remaining - 1) * 60000 };
}

export const badgeKey = (pageId: string) => 'calendarBadge:' + pageId;
