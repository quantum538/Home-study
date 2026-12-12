export const O_LEVEL_SUBJECTS = [
  'Mathematics',
  'English Language',
  'Biology',
  'Chemistry',
  'Physics',
  'Geography',
  'History and Political Education',
  'Literature in English',
  'Entrepreneurship',
  'Agriculture',
  'ICT',
  'Kiswahili',
  'Religious Education',
  'Fine Art',
  'Technology and Design',
  'Nutrition and Food Technology',
] as const;

export type OLevelSubject = (typeof O_LEVEL_SUBJECTS)[number];

export const DEFAULT_SUBJECT: OLevelSubject = 'Biology';

export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const MON_SUN_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function toIsoDate(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatTime12(hhmm: string): string {
  const [hStr, mStr] = String(hhmm || '17:00').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatMinutesTotal(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} hr${h > 1 ? 's' : ''}` : `${h}h ${m}m`;
}

export function shortWeekdayLabel(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(date);
}
