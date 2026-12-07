'use client';

import { FormEvent, useState } from 'react';
import { pedir } from '@/lib/pedir';

export function CambiarPassword({ endpoint = '/api/auth/password', minimo = 8 }: { endpoint?: string; minimo?: number }) {
  const [estado, setEstado] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const enviar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    if (d.get('nueva') !== d.get('repetir')) {
      return setEstado({ tipo: 'error', texto: 'Las contraseñas nuevas no coinciden.' });
    }
    setOcupado(true);
    const r = await pedir(endpoint, { method: 'POST', json: { actual: d.get('actual'), nueva: d.get('nueva') } });
    setOcupado(false);
    if (!r.ok) return setEstado({ tipo: 'error', texto: r.error });
    form.reset();
    setEstado({ tipo: 'ok', texto: 'Contraseña cambiada. Se cerró tu sesión en los demás dispositivos.' });
  };

  const input = 'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm';
  return (
    <form onSubmit={enviar} className="mt-6 space-y-3">
      <label className="block text-xs font-medium text-gray-600">
        Contraseña actual
        <input name="actual" type="password" autoComplete="current-password" required className={input} />
      </label>
      <label className="block text-xs font-medium text-gray-600">
        Nueva (mínimo {minimo} caracteres)
        <input name="nueva" type="password" autoComplete="new-password" minLength={minimo} required className={input} />
      </label>
      <label className="block text-xs font-medium text-gray-600">
        Repite la nueva
        <input name="repetir" type="password" autoComplete="new-password" minLength={minimo} required className={input} />
      </label>
      {estado && (
        <p role={estado.tipo === 'error' ? 'alert' : 'status'} className={`rounded-md px-3 py-2 text-xs ${estado.tipo === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>
          {estado.texto}
        </p>
      )}
      <button type="submit" disabled={ocupado} className="w-full rounded-lg px-4 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60" style={{ backgroundColor: 'var(--color-primary)' }}>
        {ocupado ? 'Guardando…' : 'Cambiar contraseña'}
      </button>
    </form>
  );
}
