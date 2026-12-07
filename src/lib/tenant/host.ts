/** Header interno con el tenant resuelto por src/proxy.ts. Nunca se confía en el del cliente. */
export const TENANT_HEADER = 'x-terra-tenant';

/** Header interno: la petición es de /superadmin (no depende de una marca). */
export const ZONA_HEADER = 'x-terra-zona';

/** Rutas de la plataforma que funcionan aunque el dominio no tenga marca (o esté suspendida). */
export function esRutaDePlataforma(pathname: string): boolean {
  return /^\/(superadmin|api\/superadmin|api\/logo)(\/|$)/.test(pathname);
}

/** Cookie del selector de marca; solo se respeta con NEXT_PUBLIC_DEMO=true. */
export const DEMO_TENANT_COOKIE = 'terra_demo_tenant';

/** "Alpha.Terra-SaaS.com:443." -> "alpha.terra-saas.com" */
export function normalizeHost(host: string | null | undefined): string | null {
  if (!host) return null;
  let h = host.trim().toLowerCase();
  if (h.startsWith('[')) {
    // IPv6 literal: [::1]:3000
    const end = h.indexOf(']');
    h = end > 0 ? h.slice(0, end + 1) : h;
  } else {
    h = h.split(':')[0];
  }
  h = h.replace(/\.$/, '');
  return h || null;
}

const TENANT_ID_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

export function isValidTenantId(id: string | null | undefined): id is string {
  return !!id && TENANT_ID_RE.test(id);
}
