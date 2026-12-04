import 'server-only';
import { getTenantIdByDomain, tenantExists } from '@/lib/db/repo';
import { isValidTenantId, normalizeHost } from './host';

const TTL_MS = 60_000;
const cache = new Map<string, { value: string | null; expires: number }>();

async function cached(key: string, load: () => Promise<string | null>): Promise<string | null> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await load();
  cache.set(key, { value, expires: Date.now() + TTL_MS });
  if (cache.size > 1_000) cache.delete(cache.keys().next().value as string);
  return value;
}

/**
 * Tenant de una petición:
 *  1. En modo demo, el elegido en el selector de marca (cookie).
 *  2. El dueño del dominio.
 *  3. DEFAULT_TENANT_ID (localhost, previews de Vercel).
 * Devuelve null si nada coincide.
 */
export async function resolveTenantId(opts: {
  host: string | null;
  demoTenant?: string | null;
  demoMode: boolean;
}): Promise<string | null> {
  if (opts.demoMode && isValidTenantId(opts.demoTenant)) {
    const demo = opts.demoTenant;
    const ok = await cached(`id:${demo}`, async () => ((await tenantExists(demo)) ? demo : null));
    if (ok) return ok;
  }

  const host = normalizeHost(opts.host);
  if (host) {
    const byDomain = await cached(`host:${host}`, () => getTenantIdByDomain(host));
    if (byDomain) return byDomain;
  }

  const fallback = process.env.DEFAULT_TENANT_ID;
  if (isValidTenantId(fallback)) {
    return cached(`id:${fallback}`, async () => ((await tenantExists(fallback)) ? fallback : null));
  }
  return null;
}
