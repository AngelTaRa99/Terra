'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { pedir } from '@/lib/pedir';

export function LoginSuper() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const enviar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    setOcupado(true);
    const r = await pedir('/api/superadmin/login', { method: 'POST', json: { email: d.get('email'), password: d.get('password') } });
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    router.refresh();
  };
  const input = 'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm';
  return (
    <main className="mx-auto max-w-sm px-6 py-24">
      <h1 className="text-xl font-bold text-gray-800">Terra · Superadmin</h1>
      <p className="mt-1 text-xs text-gray-500">Acceso solo para el dueño de la plataforma.</p>
      <form onSubmit={enviar} className="mt-6 space-y-3">
        <label className="block text-xs font-medium text-gray-600">
          Correo
          <input name="email" type="email" autoComplete="username" required className={input} />
        </label>
        <label className="block text-xs font-medium text-gray-600">
          Contraseña
          <input name="password" type="password" autoComplete="current-password" required className={input} />
        </label>
        {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        <button type="submit" disabled={ocupado} className="w-full rounded-lg px-4 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60" style={{ backgroundColor: 'var(--color-primary)' }}>
          {ocupado ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  );
}

export function SalirSuper() {
  const router = useRouter();
  return (
    <button
      onClick={() => void pedir('/api/superadmin/logout', { method: 'POST' }).then(() => router.refresh())}
      className="rounded-full border border-gray-300 bg-white px-3 py-1.5 hover:border-gray-400"
    >
      Salir
    </button>
  );
}
