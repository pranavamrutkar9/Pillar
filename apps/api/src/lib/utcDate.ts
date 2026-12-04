/**
 * Formats a Date as YYYY-MM-DD in UTC.
 */
export function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Normalizes a Date (or YYYY-MM-DD string) to UTC midnight (00:00:00.000Z)
 * for PostgreSQL @db.Date comparisons and upserts.
 */
export function toUtcMidnightDate(input: Date | string): Date {
  const dateKey = input instanceof Date ? toUtcDateKey(input) : input.slice(0, 10);
  return new Date(`${dateKey}T00:00:00.000Z`);
}
