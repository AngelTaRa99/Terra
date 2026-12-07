import type { Metadata } from 'next';
import type { CSSProperties } from 'react';
import './globals.css';
import { TenantProvider } from '@/lib/TenantProvider';
import { getRequestTenant } from '@/lib/tenant/server';
import { listTenantOptions } from '@/lib/db/repo';
import { isDemoMode } from '@/lib/demo';
import { headers } from 'next/headers';
import { ZONA_HEADER } from '@/lib/tenant/host';
import { TEMA_DEFAULT } from '@/lib/marcas';

export async function generateMetadata(): Promise<Metadata> {
  const tenant = await getRequestTenant();
  return {
    title: tenant ? `${tenant.nombre} · Terrenos` : 'Terra',
    description: tenant
      ? `Mapa interactivo de terrenos disponibles de ${tenant.nombre}`
      : 'Mapa interactivo de terrenos',
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const tenant = await getRequestTenant();
  if (!tenant && (await headers()).get(ZONA_HEADER) === 'superadmin') {
    // /superadmin no depende de una marca: colores neutros de Terra.
    const vars = {
      '--color-primary': TEMA_DEFAULT.primary,
      '--color-secondary': TEMA_DEFAULT.secondary,
      '--color-accent': TEMA_DEFAULT.accent,
      '--color-map-bg': TEMA_DEFAULT.mapBackground,
    } as CSSProperties;
    return (
      <html lang="es" style={vars}>
        <body className="min-h-screen" style={{ backgroundColor: 'var(--color-map-bg)' }}>{children}</body>
      </html>
    );
  }
  if (!tenant) {
    // El proxy ya responde 404 a dominios sin tenant; esto cubre un tenant desactivado.
    return (
      <html lang="es">
        <body>Dominio no configurado</body>
      </html>
    );
  }
  const tenantOptions = isDemoMode() ? await listTenantOptions() : [];

  // Tema del tenant desde el servidor: sin parpadeo de colores al cargar.
  const themeVars = {
    '--color-primary': tenant.tema.primary,
    '--color-secondary': tenant.tema.secondary,
    '--color-accent': tenant.tema.accent,
    '--color-map-bg': tenant.tema.mapBackground,
  } as CSSProperties;

  return (
    <html lang="es" style={themeVars}>
      <body className="min-h-screen" style={{ backgroundColor: 'var(--color-map-bg)' }}>
        <TenantProvider tenant={tenant} tenantOptions={tenantOptions}>
          {children}
        </TenantProvider>
      </body>
    </html>
  );
}
