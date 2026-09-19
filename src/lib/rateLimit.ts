// Limitador en memoria (por proceso). Con más de una instancia o serverless
// los contadores no se comparten: usa un store compartido (Redis, upstash, etc.).
const buckets = new Map<string, number[]>();

export function rateLimitByIp(ip: string, windowMs: number, max: number): boolean {
  const now = Date.now();
  const recent = (buckets.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    buckets.set(ip, recent);
    return false;
  }
  recent.push(now);
  buckets.set(ip, recent);
  return true;
}