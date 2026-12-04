/** "3 d 4 h", "2 h 14 min", "5 min", "40 s". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const days = Math.floor(s / 86_400);
  const hours = Math.floor((s % 86_400) / 3_600);
  const minutes = Math.floor((s % 3_600) / 60);
  if (days > 0) return `${days} d ${hours} h`;
  if (hours > 0) return `${hours} h ${minutes} min`;
  if (minutes > 0) return `${minutes} min`;
  return `${s} s`;
}

/** "5 min ago" for an ISO time, from now. */
export function formatAgo(iso: string, now = Date.now()): string {
  return `${formatDuration((now - Date.parse(iso)) / 1000)} ago`;
}

/** "cpuTemperature" → "CPU temperature". */
export function featureName(feature: string): string {
  const words = feature.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(' ');
  return words.map((word, i) => (['cpu', 'gpu', 'ram'].includes(word) ? word.toUpperCase() : i === 0 ? word[0].toUpperCase() + word.slice(1) : word)).join(' ');
}
