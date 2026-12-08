'use client';

import { Proyecto } from '@/types';
import { useState, FormEvent, memo } from 'react';
import Image from 'next/image';
import { useTenant } from '@/lib/TenantProvider';
import { AuthUser } from '@/hooks/useAuth';
import { DemoPerfil, isDemoMode } from '@/lib/demo';
import Link from 'next/link';

interface HeaderProps {
  projects: Proyecto[];
  selectedProjectId: string;
  onProjectChange: (id: string) => void;
  user: AuthUser | null;
  onLogin: (email: string, password: string) => Promise<boolean>;
  onDemoLogin: (n: DemoPerfil) => Promise<string | null>;
  onLogout: () => void;
}

export const Header = memo(function Header({
  projects,
  selectedProjectId,
  onProjectChange,
  user,
  onLogin,
  onDemoLogin,
  onLogout,
}: HeaderProps) {
  const [open, setOpen] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const current = projects.find((p) => p.id === selectedProjectId);
  const { tenant, tenantOptions, switchTenant } = useTenant();

  const demoEnabled = isDemoMode();

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const ok = await onLogin(email.trim(), password);
    setBusy(false);
    if (ok) {
      setShowLogin(false);
      setEmail('');
      setPassword('');
    } else {
      setError('Credenciales inválidas');
    }
  };

  const handleDemoLogin = async (n: DemoPerfil) => {
    setError('');
    setBusy(true);
    const err = await onDemoLogin(n);
    setBusy(false);
    if (err) setError(`No se pudo iniciar el acceso demo: ${err}`);
    else setShowLogin(false);
  };

  return (
    <header className="sticky top-0 z-40 flex items-center gap-2 px-3 py-3 sm:gap-3 sm:px-6 sm:py-4" style={{ backgroundColor: 'var(--color-map-bg)' }}>
      <div className="flex items-center gap-3">
        {tenant.logoUrl && (
        <Image
          src={tenant.logoUrl}
          alt={tenant.nombre}
          width={32}
          height={32}
          // El logo subido se sirve desde /api/logo con ?v=; no pasa por el optimizador de imágenes.
          unoptimized={tenant.logoUrl.startsWith('/api/logo/')}
          className="rounded-full object-cover"
          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
        />
        )}
        <span className="hidden text-sm font-semibold sm:block" style={{ color: 'var(--color-primary)' }}>
          {tenant.nombre}
        </span>
      </div>

      <div className="relative min-w-0 flex-1 sm:flex-none">
        <button
          onClick={() => setOpen(!open)}
          className="flex w-full min-w-0 items-center gap-2 rounded-full border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 shadow-sm hover:border-gray-400 hover:shadow-md transition-all sm:w-auto sm:gap-3 sm:px-6 sm:py-2.5 sm:text-sm"
        >
          <svg className="h-4 w-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <span className="truncate">{current?.nombre ?? 'Seleccionar proyecto'}</span>
          <svg className={`h-4 w-4 text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {open && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
            <div className="absolute left-0 top-full z-20 mt-2 w-full min-w-[12rem] max-w-[min(16rem,calc(100vw-2rem))] rounded-2xl border border-gray-200 bg-white py-1 shadow-xl sm:left-1/2 sm:w-64 sm:-translate-x-1/2">
              {projects.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    onProjectChange(p.id);
                    setOpen(false);
                  }}
                  className={`w-full px-5 py-2.5 text-left text-sm transition-colors hover:bg-gray-100 ${
                    p.id === selectedProjectId ? 'font-semibold' : 'text-gray-700'
                  }`}
                  style={p.id === selectedProjectId ? { color: 'var(--color-primary)' } : undefined}
                >
                  {p.nombre}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2 sm:min-w-0 sm:flex-1 sm:gap-3">
        {demoEnabled && tenantOptions.length > 1 && (
        <label className="hidden items-center gap-2 text-xs text-gray-500 md:flex">
          Marca
          <select
            value={tenant.id}
            onChange={(e) => void switchTenant(e.target.value)}
            className="rounded-full border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm focus:outline-none"
            style={{ color: 'var(--color-primary)' }}
          >
            {tenantOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
              </option>
            ))}
          </select>
        </label>
        )}

        {user ? (
          <div className="flex items-center gap-2 sm:gap-3">
            {user.rol === 'admin' && (
              <Link
                href="/admin"
                className="rounded-full px-3 py-2 text-xs font-medium text-white shadow-sm hover:opacity-90 sm:px-4"
                style={{ backgroundColor: 'var(--color-primary)' }}
              >
                Panel
              </Link>
            )}
            <Link
              href={user.rol === 'admin' ? '/admin/prospectos' : '/prospectos'}
              className="rounded-full border border-gray-300 bg-white px-3 py-2 text-xs font-medium shadow-sm hover:border-gray-400 hover:shadow-md transition-all sm:px-4"
              style={{ color: 'var(--color-primary)' }}
            >
              Prospectos
            </Link>
            <Link
              href="/cuenta"
              title="Mi perfil: mis ventas y contraseña"
              aria-label="Mi perfil"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-600 shadow-sm hover:border-gray-400 sm:h-auto sm:w-auto sm:gap-2 sm:border-0 sm:bg-transparent sm:text-xs sm:font-medium sm:text-gray-700 sm:shadow-none sm:hover:underline"
            >
              <svg className="h-4 w-4 sm:hidden" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              <span className="hidden h-2 w-2 rounded-full bg-emerald-500 sm:inline-block" />
              <span className="hidden sm:inline">{user.nombre}</span>
            </Link>
            <button
              onClick={onLogout}
              className="rounded-full border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-600 shadow-sm hover:border-gray-400 hover:shadow-md transition-all sm:px-4"
            >
              Salir
            </button>
          </div>
        ) : (
          <button
            onClick={() => setShowLogin(true)}
            className="rounded-full px-4 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:opacity-90 sm:px-5 sm:py-2.5 sm:text-sm"
            style={{ backgroundColor: 'var(--color-primary)' }}
          >
            Acceso vendedor
          </button>
        )}

        {showLogin && (
          <>
            <div className="fixed inset-0 z-40 bg-black/30" onClick={() => setShowLogin(false)} />
            <div className="fixed left-1/2 top-1/2 z-50 w-[min(22rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-gray-200 bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-gray-800">Acceso vendedor</h3>
                <button
                  onClick={() => setShowLogin(false)}
                  className="rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
                >
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <form onSubmit={handleLoginSubmit} className="mt-4 space-y-3">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Correo"
                  aria-label="Correo"
                  required
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:outline-none"
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Contraseña"
                  aria-label="Contraseña"
                  required
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:outline-none"
                />
                {error && <p className="text-xs text-red-600">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg px-4 py-2.5 text-sm font-medium text-white transition-colors hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--color-primary)' }}
                >
                  {busy ? 'Entrando…' : 'Entrar'}
                </button>
              </form>
              {demoEnabled && (
                <>
                  <p className="mt-4 text-center text-xs font-medium text-gray-500">Modo demo</p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {([0, 1, 'admin'] as const).map((n) => (
                      <button
                        key={n}
                        onClick={() => void handleDemoLogin(n)}
                        disabled={busy}
                        className="rounded-lg border border-gray-300 px-2 py-2.5 text-xs font-medium text-gray-600 hover:border-gray-400 disabled:opacity-50"
                      >
                        {n === 'admin' ? 'Admin' : `Vendedor ${n + 1}`}
                      </button>
                    ))}
                  </div>
                  <p className="mt-3 text-center text-xs text-gray-400">
                    Usuarios de prueba de {tenant.nombre}. Usa uno distinto en cada navegador
                    para probar varios a la vez.
                  </p>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </header>
  );
});