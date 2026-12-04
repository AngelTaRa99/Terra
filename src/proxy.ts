import { NextRequest, NextResponse } from 'next/server';
import { resolveTenantId } from '@/lib/tenant/resolve';
import { DEMO_TENANT_COOKIE, TENANT_HEADER } from '@/lib/tenant/host';
import { isDemoMode } from '@/lib/demo';

/**
 * Resuelve el tenant por host y lo pasa a la app en un header interno.
 * El header que mande el cliente se descarta siempre.
 */
export async function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete(TENANT_HEADER);

  const tenantId = await resolveTenantId({
    host: request.headers.get('host'),
    demoTenant: request.cookies.get(DEMO_TENANT_COOKIE)?.value,
    demoMode: isDemoMode(),
  });

  if (!tenantId) {
    return new NextResponse('Dominio no configurado', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  headers.set(TENANT_HEADER, tenantId);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|icon.svg|logos/|robots.txt).*)'],
};
