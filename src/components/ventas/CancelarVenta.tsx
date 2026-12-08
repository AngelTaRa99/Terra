'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { pedir } from '@/lib/pedir';

/** Cancelación de una venta (solo admin): pide confirmación y un motivo opcional. */
export function CancelarVenta({ folio, clave }: { folio: number; clave: string }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cancelar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const motivo = String(new FormData(e.currentTarget).get('motivo') ?? '');
    setOcupado(true);
    setError(null);
    const r = await pedir(`/api/ventas/${folio}/cancelar`, { method: 'POST', json: { motivo } });
    setOcupado(false);
    if (!r.ok) setError(r.error);
    else router.refresh();
  };

  if (!abierto) {
    return (
      <button onClick={() => setAbierto(true)} className="mt-6 text-sm font-medium text-red-700 underline">
        Cancelar esta venta
      </button>
    );
  }
  return (
    <form onSubmit={cancelar} className="mt-6 space-y-2 rounded-xl border border-red-200 bg-red-50 p-4">
      <p className="text-sm font-semibold text-red-800">¿Cancelar la venta de {clave}?</p>
      <p className="text-xs text-red-700">El terreno vuelve a estar disponible. La venta queda en el historial como cancelada.</p>
      <label className="block text-xs font-medium text-red-800">
        Motivo (opcional)
        <input name="motivo" maxLength={500} className="mt-1 w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-sm" />
      </label>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={ocupado} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {ocupado ? 'Cancelando…' : 'Sí, cancelar venta'}
        </button>
        <button type="button" onClick={() => setAbierto(false)} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-600">
          No
        </button>
      </div>
    </form>
  );
}
