/** Client-safe East Africa Time helpers (UTC+3, no daylight saving). */
export function toEatInput(iso: string | null | undefined) {
  if (!iso) return "";
  return new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString().slice(0, 16);
}
export function fromEatInput(v: string) {
  return new Date(`${v}:00+03:00`).toISOString();
}
export function eat(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", ...opts }).format(new Date(iso));
}
