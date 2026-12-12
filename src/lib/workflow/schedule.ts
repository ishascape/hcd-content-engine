/**
 * Scheduling helpers. All business times are East Africa Time
 * (Africa/Nairobi, UTC+3, no daylight saving).
 */
export const TZ = "Africa/Nairobi";
const OFFSET = "+03:00";

export function nairobiDateParts(d: Date) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  const parts = Object.fromEntries(f.formatToParts(d).map((p) => [p.type, p.value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), weekday: parts.weekday as string, hour: Number(parts.hour), minute: Number(parts.minute) };
}

export function atNairobi(dateYmd: string, time: string) {
  return new Date(`${dateYmd}T${time}:00${OFFSET}`);
}

export function ymd(d: Date) {
  const p = nairobiDateParts(d);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function formatEAT(iso: string | Date | null | undefined, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...opts }).format(new Date(iso));
}

const SLOTS = ["09:00", "12:30", "17:30"];
const PREFERRED_DAYS = ["Tue", "Wed", "Thu", "Mon", "Fri"];

/**
 * Proposes publishing slots on weekday mornings and lunchtimes, spreading
 * posts across the week and never putting two on the same day.
 */
export function proposeSchedule(count: number, opts: { start?: Date; perWeek?: number; taken?: string[] } = {}): string[] {
  const perWeek = Math.max(1, Math.min(5, opts.perWeek ?? 3));
  const days = PREFERRED_DAYS.slice(0, perWeek);
  const taken = new Set((opts.taken ?? []).map((t) => ymd(new Date(t))));
  const out: string[] = [];
  const cursor = new Date((opts.start ?? new Date()).getTime() + 24 * 3600 * 1000);
  let guard = 0;
  while (out.length < count && guard < 400) {
    guard++;
    const p = nairobiDateParts(cursor);
    const day = ymd(cursor);
    if (days.includes(p.weekday) && !taken.has(day)) {
      const slot = SLOTS[out.length % 2];
      out.push(atNairobi(day, slot).toISOString());
      taken.add(day);
    }
    cursor.setTime(cursor.getTime() + 24 * 3600 * 1000);
  }
  return out;
}
