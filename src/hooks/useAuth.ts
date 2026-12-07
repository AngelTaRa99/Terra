'use client';

import { useCallback, useEffect, useState } from 'react';
import type { DemoPerfil } from '@/lib/demo';

export interface AuthUser {
  id: string;
  nombre: string;
  email: string;
  tenantId: string;
  rol: 'admin' | 'vendedor';
}

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AuthUser | null) => {
        if (data?.rol === 'vendedor' || data?.rol === 'admin') setUser(data);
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
    if (data?.rol === 'vendedor' || data?.rol === 'admin') setUser(data);
    return true;
  }, []);

  /** Devuelve null si entró, o el motivo del error para mostrarlo. */
  const loginDemo = useCallback(async (n: DemoPerfil = 0): Promise<string | null> => {
    try {
      const res = await fetch('/api/auth/demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ n }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) return data?.error ?? `Error ${res.status}`;
      if (data?.rol === 'vendedor' || data?.rol === 'admin') setUser(data as AuthUser);
      return null;
    } catch {
      return 'Sin conexión con el servidor';
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    setUser(null);
  }, []);

  /** La sesión dejó de valer en el servidor (p. ej. revocada): solo limpia la UI. */
  const clearUser = useCallback(() => setUser(null), []);

  return { user, loading, login, loginDemo, logout, clearUser };
}