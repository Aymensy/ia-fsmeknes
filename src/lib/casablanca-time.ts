export const CASABLANCA_TZ = "Africa/Casablanca";

function getPartsMap(date: Date): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CASABLANCA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }
  return map;
}

function getZoneEpochFromUtc(utcMs: number): number {
  const m = getPartsMap(new Date(utcMs));
  return Date.UTC(
    Number(m.year),
    Number(m.month) - 1,
    Number(m.day),
    Number(m.hour),
    Number(m.minute),
    Number(m.second)
  );
}

const FR_WEEKDAYS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const FR_MONTHS = [
  "janv.", "févr.", "mars", "avr.", "mai", "juin",
  "juil.", "août", "sept.", "oct.", "nov.", "déc.",
];

/**
 * Deterministic French date formatting (Casablanca time). Built from numeric
 * parts only: Intl "fr-FR" output differs between Node (SSR) and Safari/WebKit
 * (e.g. "…, 08:30" vs "… à 08:30"), which caused React hydration error #418
 * on every iPhone page load.
 */
export function formatCasablancaFr(
  iso: string,
  options: { weekday?: boolean; year?: boolean; time?: boolean } = {}
): string | null {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  try {
    const m = getPartsMap(parsed);
    const year = Number(m.year);
    const monthIndex = Number(m.month) - 1;
    const day = Number(m.day);
    let out = `${m.day} ${FR_MONTHS[monthIndex]}`;
    if (options.year !== false) out += ` ${year}`;
    if (options.weekday) {
      out = `${FR_WEEKDAYS[new Date(Date.UTC(year, monthIndex, day)).getUTCDay()]} ${out}`;
    }
    if (options.time) out += `, ${m.hour === "24" ? "00" : m.hour}:${m.minute}`;
    return out;
  } catch {
    return null;
  }
}

export function formatCasablancaDateTime(iso: string): string {
  return formatCasablancaFr(iso, { weekday: true, time: true }) ?? iso;
}

export function isoToCasablancaInput(iso: string): string {
  try {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return "";
    const m = getPartsMap(parsed);
    return `${m.year}-${m.month}-${m.day}T${m.hour}:${m.minute}`;
  } catch {
    return "";
  }
}

export function casablancaInputToIso(localValue: string): string | null {
  const trimmed = localValue.trim();
  const match = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/
  );
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? "0");

  const targetUtcLike = Date.UTC(year, month - 1, day, hour, minute, second);
  if (!Number.isFinite(targetUtcLike)) return null;

  let guess = targetUtcLike;
  guess += targetUtcLike - getZoneEpochFromUtc(guess);
  guess += targetUtcLike - getZoneEpochFromUtc(guess);

  const finalDate = new Date(guess);
  if (Number.isNaN(finalDate.getTime())) return null;
  return finalDate.toISOString();
}
