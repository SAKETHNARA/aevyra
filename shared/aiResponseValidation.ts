export interface AiItineraryDraft {
  destination: string;
  days: Array<{
    dayNumber: number;
    title: string;
    activities: Array<{title: string; location: string; startTime?: string; durationMinutes?: number}>;
  }>;
  caveats: string[];
}

const MAX_TEXT = 240;
function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, MAX_TEXT) : fallback;
}

export function validateAiItineraryDraft(value: unknown): AiItineraryDraft | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const destination = text(raw.destination);
  const rawDays = Array.isArray(raw.days) ? raw.days : [];
  if (!destination || rawDays.length < 1 || rawDays.length > 60) return null;
  const days = rawDays.map((rawDay, index) => {
    if (!rawDay || typeof rawDay !== 'object' || Array.isArray(rawDay)) return null;
    const day = rawDay as Record<string, unknown>;
    const rawActivities = Array.isArray(day.activities) ? day.activities : [];
    const activities = rawActivities.slice(0, 30).map((rawActivity) => {
      if (!rawActivity || typeof rawActivity !== 'object' || Array.isArray(rawActivity)) return null;
      const activity = rawActivity as Record<string, unknown>;
      const title = text(activity.title);
      const location = text(activity.location);
      if (!title || !location) return null;
      const durationMinutes = typeof activity.durationMinutes === 'number' && Number.isFinite(activity.durationMinutes)
        ? Math.max(15, Math.min(720, Math.round(activity.durationMinutes))) : undefined;
      return {title, location, startTime: text(activity.startTime) || undefined, durationMinutes};
    });
    if (activities.some((activity) => activity === null)) return null;
    return {dayNumber: index + 1, title: text(day.title, `Day ${index + 1}`), activities: activities as AiItineraryDraft['days'][number]['activities']};
  });
  if (days.some((day) => day === null)) return null;
  const caveats = Array.isArray(raw.caveats)
    ? raw.caveats.filter((item): item is string => typeof item === 'string').map((item) => item.trim().slice(0, MAX_TEXT)).filter(Boolean).slice(0, 8) : [];
  return {destination, days: days as AiItineraryDraft['days'], caveats};
}

export function parseAiJson<T>(raw: string, validator: (value: unknown) => T | null): T | null {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try { return validator(JSON.parse(cleaned)); } catch { return null; }
}
