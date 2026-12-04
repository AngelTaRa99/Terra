'use client';

import { createContext, useCallback, useContext, useMemo } from 'react';
import { Tenant, TenantOption } from '@/types/tenant';
import { DEMO_TENANT_COOKIE } from '@/lib/tenant/host';

interface TenantContextValue {
  tenant: Tenant;
  /** Solo trae datos en modo demo (selector de marca). */
  tenantOptions: TenantOption[];
  switchTenant: (id: string) => Promise<void>;
}

const TenantContext = createContext<TenantContextValue | null>(null);

/**
 * El tenant lo resuelve el servidor por dominio; aquí solo se expone a los
 * componentes cliente. Los colores ya vienen inyectados en <html> por el layout.
 */
export function TenantProvider({
  tenant,
  tenantOptions,
  children,
}: {
  tenant: Tenant;
  tenantOptions: TenantOption[];
  children: React.ReactNode;
}) {
  // Cambiar de marca cierra la sesión (es de otro tenant) y recarga con el
  // inventario de la nueva marca.
  const switchTenant = useCallback(async (id: string) => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    document.cookie = `${DEMO_TENANT_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=2592000; samesite=lax`;
    window.location.reload();
  }, []);

  const value = useMemo(
    () => ({ tenant, tenantOptions, switchTenant }),
    [tenant, tenantOptions, switchTenant]
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export function useTenant(): TenantContextValue {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error('useTenant must be used within TenantProvider');
  return ctx;
}
