/**
 * Date rules for harvest dates.
 * A harvest date is a calendar day. It is stored as UTC midnight of that day
 * (e.g. "2027-05-28" → 2027-05-28T00:00:00.000Z), and "today" is the calendar day in Bangladesh.
 */
export const BD_TIME_ZONE = "Asia/Dhaka";

/** "YYYY-MM-DD" for the given instant as seen in Bangladesh. */
export function bdDayKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: BD_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** "YYYY-MM-DD" of a stored harvest date (UTC midnight). */
export function harvestDayKey(harvestDate: Date): string {
  return harvestDate.toISOString().slice(0, 10);
}

/** Normalises a client value ("2027-05-28" or an ISO string) to UTC midnight of that day. */
export function toHarvestDate(value: string | Date): Date {
  const key = value instanceof Date ? harvestDayKey(value) : value.slice(0, 10);
  return new Date(`${key}T00:00:00.000Z`);
}

/**
 * Orders close ON the harvest date, so a batch can be ordered only while
 * today (Bangladesh) is strictly before the harvest day.
 */
export function isBeforeHarvestDay(harvestDate: Date, now: Date = new Date()): boolean {
  return bdDayKey(now) < harvestDayKey(harvestDate);
}
