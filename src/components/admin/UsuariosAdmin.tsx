'use client';

import { FormEvent, useState } from 'react';
import type { UsuarioAdmin } from '@/lib/db/admin';
import { pedir } from '@/lib/pedir';

interface Props {
  inicial: UsuarioAdmin[];
  yoId: string;
}

/** Contraseña temporal que se muestra una sola vez para entregarla al usuario. */
function Temporal({ email, password, onCerrar }: { email: string; password: string; onCerrar: () => void }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
      <p>
        Contraseña temporal de <span className="font-semibold">{email}</span>. Cópiala ahora: no se vuelve a mostrar.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="rounded-md bg-white px-3 py-1.5 font-mono text-base tracking-wider">{password}</code>
        <button
          onClick={() => void navigator.clipboard.writeText(password).then(() => setCopiado(true))}
          className="rounded-full border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium"
        >
          {copiado ? 'Copiada' : 'Copiar'}
        </button>
        <button onClick={onCerrar} className="text-xs text-emerald-800 underline">Listo</button>
      </div>
      <p className="mt-2 text-xs text-emerald-800">Pídele que la cambie en “Mi contraseña” al entrar.</p>
    </div>
  );
}

export function UsuariosAdmin({ inicial, yoId }: Props) {
  const [usuarios, setUsuarios] = useState(inicial);
  const [temporal, setTemporal] = useState<{ email: string; password: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const recargar = async () => {
    const r = await pedir<UsuarioAdmin[]>('/api/admin/usuarios');
    if (r.ok) setUsuarios(r.data);
  };

  const crear = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    setOcupado('nuevo');
    const email = String(d.get('email') ?? '').trim().toLowerCase();
    const r = await pedir<{ passwordTemporal: string }>('/api/admin/usuarios', {
      method: 'POST',
      json: { nombre: d.get('nombre'), email, rol: d.get('rol') },
    });
    setOcupado(null);
    if (!r.ok) return setError(r.error);
    setError(null);
    form.reset();
    setTemporal({ email, password: r.data.passwordTemporal });
    void recargar();
  };

  const cambiar = async (u: UsuarioAdmin, cambios: { rol?: 'admin' | 'vendedor'; activo?: boolean; nuevaPassword?: true }) => {
    setOcupado(u.id);
    const r = await pedir<{ passwordTemporal?: string }>(`/api/admin/usuarios/${u.id}`, { method: 'PATCH', json: cambios });
    setOcupado(null);
    if (!r.ok) return setError(r.error);
    setError(null);
    if (r.data.passwordTemporal) setTemporal({ email: u.email, password: r.data.passwordTemporal });
    void recargar();
  };

  const input = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-800">Usuarios</h1>
        <p className="text-xs text-gray-500">
          Al desactivar a alguien, cambiarle el rol o generarle otra contraseña, se cierra su sesión en todos sus dispositivos al instante.
        </p>
      </div>

      {temporal && <Temporal {...temporal} onCerrar={() => setTemporal(null)} />}
      {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

      <section className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full min-w-[40rem] text-sm">
          <thead className="bg-gray-50 text-left text-xs text-gray-500">
            <tr>
              <th className="px-4 py-2 font-medium">Nombre</th>
              <th className="px-3 py-2 font-medium">Rol</th>
              <th className="px-3 py-2 text-right font-medium">Prospectos abiertos</th>
              <th className="px-4 py-2 text-right font-medium">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {usuarios.map((u) => {
              const yo = u.id === yoId;
              const busy = ocupado === u.id;
              return (
                <tr key={u.id} className={u.activo ? '' : 'bg-gray-50 text-gray-400'}>
                  <td className="px-4 py-2">
                    <p className={`font-medium ${u.activo ? 'text-gray-800' : ''}`}>{u.nombre}{yo && <span className="ml-1 text-xs text-gray-400">(tú)</span>}</p>
                    <p className="text-xs text-gray-500">{u.email}</p>
                  </td>
                  <td className="px-3 py-2">
                    <select
                      aria-label={`Rol de ${u.nombre}`}
                      value={u.rol}
                      disabled={yo || busy || !u.activo}
                      onChange={(e) => void cambiar(u, { rol: e.target.value as 'admin' | 'vendedor' })}
                      className="rounded-lg border border-gray-300 bg-white px-2 py-1 text-xs disabled:opacity-60"
                    >
                      <option value="vendedor">Vendedor</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{u.prospectosAbiertos}</td>
                  <td className="px-4 py-2 text-right">
                    <div className="flex justify-end gap-2">
                      {u.activo && !yo && (
                        <button disabled={busy} onClick={() => void cambiar(u, { nuevaPassword: true })} className="rounded-full border border-gray-300 bg-white px-3 py-1 text-xs text-gray-600 hover:border-gray-400 disabled:opacity-50">
                          Nueva contraseña
                        </button>
                      )}
                      {!yo && (
                        <button
                          disabled={busy}
                          onClick={() => void cambiar(u, { activo: !u.activo })}
                          className={`rounded-full px-3 py-1 text-xs font-medium disabled:opacity-50 ${u.activo ? 'border border-red-200 bg-white text-red-700 hover:border-red-300' : 'text-white'}`}
                          style={u.activo ? undefined : { backgroundColor: 'var(--color-primary)' }}
                        >
                          {u.activo ? 'Desactivar' : 'Reactivar'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <p className="-mt-3 text-xs text-gray-500">
        Los prospectos de un vendedor desactivado siguen asignados a él; reasígnalos desde Prospectos.
      </p>

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="text-sm font-semibold text-gray-800">Agregar usuario</h2>
        <form onSubmit={crear} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
          <label className="block">
            <span className="text-xs font-medium text-gray-600">Nombre</span>
            <input name="nombre" required minLength={2} maxLength={255} className={input} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-600">Correo</span>
            <input name="email" type="email" required maxLength={255} className={input} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-600">Rol</span>
            <select name="rol" defaultValue="vendedor" className={input}>
              <option value="vendedor">Vendedor</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={ocupado === 'nuevo'}
            className="rounded-full px-5 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
            style={{ backgroundColor: 'var(--color-primary)' }}
          >
            {ocupado === 'nuevo' ? 'Creando…' : 'Crear'}
          </button>
        </form>
        <p className="mt-2 text-xs text-gray-500">Se genera una contraseña temporal que verás una sola vez para entregársela.</p>
      </section>
    </div>
  );
}
