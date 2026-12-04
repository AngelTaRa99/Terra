import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { getTenantById } from '@/lib/db/repo';
import { Tenant } from '@/types/tenant';
import { TENANT_HEADER } from './host';

/** Tenant de la petición actual (resuelto por src/proxy.ts). */
export const getRequestTenant = cache(async (): Promise<Tenant | null> => {
  const id = (await headers()).get(TENANT_HEADER);
  return id ? getTenantById(id) : null;
});
