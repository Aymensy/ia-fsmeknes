export function formatDateTimeFr(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "Africa/Casablanca",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

export function formatRelativeTimeFr(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return formatDateTimeFr(iso);

  const diffSeconds = Math.floor((Date.now() - ts) / 1000);
  if (diffSeconds < 60) return "à l'instant";

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `il y a ${diffMinutes} min`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `il y a ${diffHours} h`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `il y a ${diffDays} j`;

  return formatDateTimeFr(iso);
}
