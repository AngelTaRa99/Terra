'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { pedir } from '@/lib/pedir';

interface Props {
  id: string;
  activo: boolean;
  logoActual: string | null;
  tieneLogoSubido: boolean;
  admins: { id: string; nombre: string; email: string; activo: boolean }[];
}

/** Logo, suspensión y admins de una marca. */
export function MarcaDetalle({ id, activo, logoActual, tieneLogoSubido, admins }: Props) {
  const router = useRouter();
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [temporal, setTemporal] = useState<{ email: string; password: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);

  const subirLogo = async (f: File | null) => {
    if (!f) return;
    const fd = new FormData();
    fd.set('archivo', f);
    setOcupado('logo');
    const r = await pedir(`/api/superadmin/tenants/${id}/logo`, { method: 'PUT', body: fd });
    setOcupado(null);
    if (!r.ok) return setAviso({ tipo: 'error', texto: r.error });
    setAviso({ tipo: 'ok', texto: 'Logo actualizado.' });
    router.refresh();
  };

  const quitarLogo = async () => {
    setOcupado('logo');
    const r = await pedir(`/api/superadmin/tenants/${id}/logo`, { method: 'DELETE' });
    setOcupado(null);
    if (!r.ok) return setAviso({ tipo: 'error', texto: r.error });
    router.refresh();
  };

  const cambiarActivo = async (nuevo: boolean) => {
    setOcupado('activo');
    const r = await pedir(`/api/superadmin/tenants/${id}`, { method: 'PATCH', json: { activo: nuevo } });
    setOcupado(null);
    setConfirmar(false);
    if (!r.ok) return setAviso({ tipo: 'error', texto: r.error });
    setAviso({ tipo: 'ok', texto: nuevo ? 'Marca reactivada.' : 'Marca suspendida: su sitio deja de responder en menos de un minuto y sus usuarios quedan fuera.' });
    router.refresh();
  };

  const crearAdmin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    const email = String(d.get('email') ?? '').trim().toLowerCase();
    setOcupado('admin');
    const r = await pedir<{ passwordTemporal: string }>(`/api/superadmin/tenants/${id}/admin`, {
      method: 'POST',
      json: { nombre: d.get('nombre'), email },
    });
    setOcupado(null);
    if (!r.ok) return setAviso({ tipo: 'error', texto: r.error });
    form.reset();
    setTemporal({ email, password: r.data.passwordTemporal });
    router.refresh();
  };

  const card = 'rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5';
  const btn = 'rounded-full border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:border-gray-400 disabled:opacity-50';

  return (
    <div className="space-y-4">
      {aviso && (
        <p role={aviso.tipo === 'error' ? 'alert' : 'status'} className={`rounded-md px-3 py-2 text-xs ${aviso.tipo === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>
          {aviso.texto}
        </p>
      )}
      {temporal && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
          Contraseña temporal de <span className="font-semibold">{temporal.email}</span> (no se vuelve a mostrar):{' '}
          <code className="rounded bg-white px-2 py-1 font-mono tracking-wider">{temporal.password}</code>
          <p className="mt-1 text-xs">Entra en el dominio de la marca con “Acceso vendedor” y la cambia en “Mi contraseña”.</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <section className={card}>
          <h2 className="text-sm font-semibold text-gray-800">Logo</h2>
          <div className="mt-3 flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-gray-200 bg-gray-50">
              {logoActual ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoActual} alt="Logo actual" className="h-full w-full object-cover" />
              ) : (
                <span className="text-xs text-gray-400">Sin logo</span>
              )}
            </div>
            <div className="space-y-2">
              <label className={`${btn} inline-block cursor-pointer`}>
                {ocupado === 'logo' ? 'Subiendo…' : 'Subir logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { void subirLogo(e.target.files?.[0] ?? null); e.target.value = ''; }} />
              </label>
              {tieneLogoSubido && <button onClick={() => void quitarLogo()} disabled={ocupado === 'logo'} className={`${btn} ml-2`}>Quitar</button>}
              <p className="text-xs text-gray-500">PNG, JPG o WebP cuadrado, hasta 300 KB.</p>
            </div>
          </div>
        </section>

        <section className={card}>
          <h2 className="text-sm font-semibold text-gray-800">Estado</h2>
          <p className="mt-1 text-sm">
            {activo ? <span className="font-medium text-emerald-700">Activa</span> : <span className="font-medium text-red-700">Suspendida</span>}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Suspender apaga su sitio y cierra las sesiones de sus usuarios. No borra nada: puedes reactivarla cuando quieras.
          </p>
          {activo ? (
            confirmar ? (
              <div className="mt-3 flex gap-2">
                <button onClick={() => void cambiarActivo(false)} disabled={ocupado === 'activo'} className="rounded-full bg-red-600 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50">Sí, suspender</button>
                <button onClick={() => setConfirmar(false)} className={btn}>Cancelar</button>
              </div>
            ) : (
              <button onClick={() => setConfirmar(true)} className="mt-3 rounded-full border border-red-200 bg-white px-4 py-1.5 text-xs font-medium text-red-700 hover:border-red-300">Suspender marca</button>
            )
          ) : (
            <button onClick={() => void cambiarActivo(true)} disabled={ocupado === 'activo'} className="mt-3 rounded-full px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50" style={{ backgroundColor: 'var(--color-primary)' }}>Reactivar</button>
          )}
        </section>
      </div>

      <section className={card}>
        <h2 className="text-sm font-semibold text-gray-800">Administradores</h2>
        {admins.length === 0 ? (
          <p className="mt-1 text-xs text-amber-700">Esta marca aún no tiene admin. Crea uno para que cargue sus KMZ y sus vendedores.</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm">
            {admins.map((a) => (
              <li key={a.id} className={a.activo ? 'text-gray-700' : 'text-gray-400 line-through'}>
                {a.nombre} <span className="text-xs text-gray-500">{a.email}</span>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={crearAdmin} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input name="nombre" placeholder="Nombre" aria-label="Nombre del admin" required minLength={2} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
          <input name="email" type="email" placeholder="Correo" aria-label="Correo del admin" required className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
          <button type="submit" disabled={ocupado === 'admin'} className="rounded-full px-4 py-2 text-xs font-medium text-white disabled:opacity-50" style={{ backgroundColor: 'var(--color-primary)' }}>
            {ocupado === 'admin' ? 'Creando…' : 'Crear admin'}
          </button>
        </form>
      </section>
    </div>
  );
}
