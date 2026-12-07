'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { slugDe } from '@/lib/slug';
import { TEMA_DEFAULT } from '@/lib/marcas';
import { pedir } from '@/lib/pedir';
import type { TenantTheme } from '@/types/tenant';

export interface MarcaInicial {
  id: string;
  nombre: string;
  dominio: string | null;
  tema: TenantTheme;
  emailContacto: string;
  whatsapp: string | null;
  visitaTimeoutMin: number;
}

const COLORES: { k: keyof TenantTheme; label: string }[] = [
  { k: 'primary', label: 'Principal' },
  { k: 'secondary', label: 'Secundario' },
  { k: 'accent', label: 'Acento' },
  { k: 'mapBackground', label: 'Fondo del mapa' },
];

/** Alta (sin `inicial`) o edición de una marca, con vista previa de los colores. */
export function MarcaForm({ inicial }: { inicial?: MarcaInicial }) {
  const router = useRouter();
  const editando = !!inicial;
  const [nombre, setNombre] = useState(inicial?.nombre ?? '');
  const [id, setId] = useState(inicial?.id ?? '');
  const [idTocado, setIdTocado] = useState(false);
  const [tema, setTema] = useState<TenantTheme>(inicial?.tema ?? TEMA_DEFAULT);
  const [estado, setEstado] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const enviar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const cuerpo = {
      nombre,
      dominio: d.get('dominio'),
      emailContacto: d.get('emailContacto'),
      whatsapp: d.get('whatsapp'),
      visitaTimeoutMin: Number(d.get('visitaTimeoutMin')),
      tema,
      ...(editando ? {} : { id }),
    };
    setOcupado(true);
    const r = editando
      ? await pedir(`/api/superadmin/tenants/${inicial.id}`, { method: 'PATCH', json: cuerpo })
      : await pedir<{ id: string }>('/api/superadmin/tenants', { method: 'POST', json: cuerpo });
    setOcupado(false);
    if (!r.ok) return setEstado({ tipo: 'error', texto: r.error });
    if (editando) {
      setEstado({ tipo: 'ok', texto: 'Cambios guardados. El sitio de la marca los toma en menos de un minuto.' });
      router.refresh();
    } else {
      router.push(`/superadmin/marcas/${id}`);
    }
  };

  const input = 'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm';
  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-medium text-gray-600">
          Nombre de la marca
          <input
            value={nombre}
            onChange={(e) => {
              setNombre(e.target.value);
              if (!editando && !idTocado) setId(slugDe(e.target.value).slice(0, 63));
            }}
            required minLength={2} maxLength={255} className={input}
          />
        </label>
        <label className="block text-xs font-medium text-gray-600">
          Identificador {editando ? '(no se puede cambiar)' : '(minúsculas y guiones)'}
          <input
            value={id}
            onChange={(e) => { setId(e.target.value.toLowerCase()); setIdTocado(true); }}
            disabled={editando} required pattern="[a-z0-9][a-z0-9-]{1,62}" className={`${input} disabled:bg-gray-50 disabled:text-gray-500`}
          />
        </label>
        <label className="block text-xs font-medium text-gray-600">
          Dominio (opcional)
          <input name="dominio" defaultValue={inicial?.dominio ?? ''} placeholder="ventas.mimarca.com" className={input} />
        </label>
        <label className="block text-xs font-medium text-gray-600">
          Correo que recibe los prospectos
          <input name="emailContacto" type="email" defaultValue={inicial?.emailContacto ?? ''} required className={input} />
        </label>
        <label className="block text-xs font-medium text-gray-600">
          WhatsApp con código de país (opcional)
          <input name="whatsapp" type="tel" defaultValue={inicial?.whatsapp ?? ''} placeholder="52 81 1234 5678" className={input} />
        </label>
        <label className="block text-xs font-medium text-gray-600">
          Minutos que dura una visita (0 = no vence)
          <input name="visitaTimeoutMin" type="number" min={0} max={1440} defaultValue={inicial?.visitaTimeoutMin ?? 30} required className={input} />
        </label>
      </div>

      <fieldset>
        <legend className="text-xs font-medium text-gray-600">Colores</legend>
        <div className="mt-2 flex flex-wrap items-center gap-4">
          {COLORES.map((c) => (
            <label key={c.k} className="flex items-center gap-2 text-xs text-gray-600">
              <input
                type="color"
                value={tema[c.k]}
                onChange={(e) => setTema((t) => ({ ...t, [c.k]: e.target.value }))}
                className="h-8 w-10 cursor-pointer rounded border border-gray-300 bg-white"
                aria-label={c.label}
              />
              {c.label}
            </label>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-3 rounded-xl border border-gray-200 p-3" style={{ backgroundColor: tema.mapBackground }} aria-hidden="true">
          <span className="text-sm font-semibold" style={{ color: tema.primary }}>{nombre || 'Mi marca'}</span>
          <span className="rounded-full px-3 py-1 text-xs font-medium text-white" style={{ backgroundColor: tema.primary }}>Acceso vendedor</span>
          <span className="rounded-full px-3 py-1 text-xs font-medium text-white" style={{ backgroundColor: tema.secondary }}>Secundario</span>
          <span className="rounded-full px-3 py-1 text-xs font-medium text-white" style={{ backgroundColor: tema.accent }}>Acento</span>
        </div>
      </fieldset>

      {estado && (
        <p role={estado.tipo === 'error' ? 'alert' : 'status'} className={`rounded-md px-3 py-2 text-xs ${estado.tipo === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>
          {estado.texto}
        </p>
      )}
      <button type="submit" disabled={ocupado} className="rounded-full px-5 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60" style={{ backgroundColor: 'var(--color-primary)' }}>
        {ocupado ? 'Guardando…' : editando ? 'Guardar cambios' : 'Crear marca'}
      </button>
    </form>
  );
}
