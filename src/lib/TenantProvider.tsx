'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { TenantConfig, getTenant, TENANTS, TENANT_DEFAULT_ID } from '@/config/tenant';

interface TenantContextValue {
  tenant: TenantConfig;
  tenants: TenantConfig[];
  tenantId: string;
  setTenantId: (id: string) => void;
}

const TenantContext = createContext<TenantContextValue | null>(null);

function defaultTenantId(): string {
  const fromEnv = process.env.NEXT_PUBLIC_TENANT_ID;
  return fromEnv && TENANTS[fromEnv] ? fromEnv : TENANT_DEFAULT_ID;
}

export function TenantProvider({ children }: { children: React.ReactNode }) {
  const [tenantId, setTenantId] = useState<string>(defaultTenantId);
  const tenant = useMemo(() => getTenant(tenantId), [tenantId]);
  const tenants = useMemo(() => Object.values(TENANTS), []);

  useEffect(() => {
    const t = tenant.theme;
    const root = document.documentElement;
    root.style.setProperty('--color-primary', t.primary);
    root.style.setProperty('--color-secondary', t.secondary);
    root.style.setProperty('--color-accent', t.accent);
    root.style.setProperty('--color-map-bg', t.mapBackground);
  }, [tenant]);

  const value = useMemo(
    () => ({ tenant, tenants, tenantId, setTenantId }),
    [tenant, tenants, tenantId]
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export function useTenant(): TenantContextValue {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error('useTenant must be used within TenantProvider');
  return ctx;
}