const DATE_KEY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "UTC",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateKey: string;
  timeLabel: string;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("zh-CN", { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function getZonedParts(iso: string, timeZone: string): ZonedDateParts | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    formatter
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  const second = Number(parts.second);
  if (![year, month, day, hour, minute, second].every(Number.isFinite)) return null;

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateKey: `${year}-${pad2(month)}-${pad2(day)}`,
    timeLabel: `${pad2(hour)}:${pad2(minute)}`,
  };
}

export function toZonedDateKey(iso: string | null | undefined, timeZone: string): string | null {
  if (!iso) return null;
  return getZonedParts(iso, timeZone)?.dateKey ?? null;
}

export function isInYear(
  iso: string | null | undefined,
  year: number,
  timeZone: string,
): boolean {
  if (!iso) return false;
  return getZonedParts(iso, timeZone)?.year === year;
}

export function formatZonedDateTime(iso: string | null | undefined, timeZone: string): string | null {
  if (!iso) return null;
  const parts = getZonedParts(iso, timeZone);
  if (!parts) return null;
  return `${parts.dateKey} ${parts.timeLabel}`;
}

export function dateKeyToUtcMs(dateKey: string): number {
  return Date.parse(`${dateKey}T00:00:00Z`);
}

export function nextDateKey(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateKey;
  date.setUTCDate(date.getUTCDate() + 1);
  return DATE_KEY_FORMATTER.format(date);
}

export function isDateKeyInYear(dateKey: string, year: number): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateKey) && dateKey.startsWith(`${year}-`);
}

export function nowIso(): string {
  return new Date().toISOString();
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}
