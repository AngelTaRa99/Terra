'use client';

import { useCallback, useEffect, useState } from 'react';

export interface AuthUser {
  id: string;
  nombre: string;
  email: string;
  tenantId: string;
  rol: 'vendedor';
}

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AuthUser | null) => {
        if (data?.rol === 'vendedor') setUser(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<boolean> => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) return false;
    const data: AuthUser = await res.json();
    if (data?.rol === 'vendedor') setUser(data);
    return true;
  }, []);

  const loginDemo = useCallback(async (tenantId: string): Promise<boolean> => {
    const res = await fetch('/api/auth/demo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId }),
    });
    if (!res.ok) return false;
    const data: AuthUser = await res.json();
    if (data?.rol === 'vendedor') setUser(data);
    return true;
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    setUser(null);
  }, []);

  return { user, loading, login, loginDemo, logout };
}