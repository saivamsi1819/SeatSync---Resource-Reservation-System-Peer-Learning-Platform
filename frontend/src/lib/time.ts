const TIME_ZONE = 'Asia/Kolkata';

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: TIME_ZONE,
});

const longDateFormatter = new Intl.DateTimeFormat('en-IN', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: TIME_ZONE,
});

const timeFormatter = new Intl.DateTimeFormat('en-IN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
  timeZone: TIME_ZONE,
});

const inputDateFormatter = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: TIME_ZONE,
});

export function formatDate(value: string | Date): string {
  return dateFormatter.format(new Date(value));
}

export function formatLongDate(value: string | Date): string {
  return longDateFormatter.format(new Date(value));
}

export function formatTime(value: string | Date): string {
  return timeFormatter.format(new Date(value));
}

export function formatRange(start: string | Date, end: string | Date): string {
  return `${formatDate(start)} · ${formatTime(start)} – ${formatTime(end)}`;
}

export function todayInputValue(): string {
  return inputDateFormatter.format(new Date());
}

/** Next Saturday in IST, or today if today is already Saturday. */
export function nextSaturdayInputValue(): string {
  const today = new Date();
  const istToday = new Date(`${inputDateFormatter.format(today)}T12:00:00+05:30`);
  const day = istToday.getUTCDay(); // 0 Sun, 6 Sat; noon IST avoids boundary issues
  const offset = day === 6 ? 0 : (6 - day + 7) % 7;
  istToday.setUTCDate(istToday.getUTCDate() + offset);
  return inputDateFormatter.format(istToday);
}

export function isWeekendInputValue(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00+05:30`);
  const day = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: TIME_ZONE,
  }).format(date);
  return day === 'Sat' || day === 'Sun';
}

export function toIso(value: string, time: string): string {
  return new Date(`${value}T${time}:00+05:30`).toISOString();
}

export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}
