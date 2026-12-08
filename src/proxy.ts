import { NextRequest, NextResponse } from 'next/server';
import { resolveTenantId } from '@/lib/tenant/resolve';
import { DEMO_TENANT_COOKIE, esRutaDePlataforma, TENANT_HEADER, ZONA_HEADER } from '@/lib/tenant/host';
import { isDemoMode } from '@/lib/demo';
import { nuevoNonce, politicaCsp } from '@/lib/csp';

/**
 * Resuelve el tenant por host y lo pasa a la app en un header interno.
 * El header que mande el cliente se descarta siempre.
 */
export async function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  const nonce = nuevoNonce();
  const csp = politicaCsp(nonce, {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    dev: process.env.NODE_ENV !== 'production',
  });
  // Next.js toma el nonce de esta cabecera de la petición para sus scripts.
  headers.set('content-security-policy', csp);
  headers.set('x-nonce', nonce);
  const seguir = () => {
    const res = NextResponse.next({ request: { headers } });
    // Las API devuelven JSON o PDF: una CSP ahí puede impedir que el visor de PDF del navegador abra el contrato.
    if (!request.nextUrl.pathname.startsWith('/api/')) res.headers.set('Content-Security-Policy', csp);
    return res;
  };
  headers.delete(TENANT_HEADER);
  headers.delete(ZONA_HEADER);
  const plataforma = esRutaDePlataforma(request.nextUrl.pathname);
  if (plataforma) headers.set(ZONA_HEADER, 'superadmin');

  const tenantId = await resolveTenantId({
    host: request.headers.get('host'),
    demoTenant: request.cookies.get(DEMO_TENANT_COOKIE)?.value,
    demoMode: isDemoMode(),
  });

  if (!tenantId) {
    // /superadmin y el logo funcionan aunque el dominio no tenga marca activa.
    if (plataforma) return seguir();
    return new NextResponse('Dominio no configurado', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  headers.set(TENANT_HEADER, tenantId);
  return seguir();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|icon.svg|logos/|robots.txt).*)'],
};
