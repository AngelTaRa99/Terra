'use client';

import { useEffect, useRef, useState } from 'react';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Canal Broadcast del inventario de una marca (lo alimenta un trigger en la base). */
export function canalInventario(tenantId: string): string {
  return `terra:inventario:${tenantId}`;
}

/**
 * Escucha en Supabase Realtime los avisos de cambio del inventario de la marca
 * y llama a `onCambio`. Devuelve si la conexión está activa. Sin las variables
 * NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY no hace nada y la
 * app sigue con el refresco periódico.
 */
export function useInventarioEnVivo(
  tenantId: string,
  onCambio: () => void,
  onEstado?: (texto: string) => void
): boolean {
  const [conectado, setConectado] = useState(false);
  const onCambioRef = useRef(onCambio);

  const onEstadoRef = useRef(onEstado);

  useEffect(() => {
    onCambioRef.current = onCambio;
    onEstadoRef.current = onEstado;
  }, [onCambio, onEstado]);

  useEffect(() => {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !tenantId) {
      const faltan = [
        !SUPABASE_URL && 'NEXT_PUBLIC_SUPABASE_URL',
        !SUPABASE_ANON_KEY && 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
        !tenantId && 'tenant',
      ].filter(Boolean);
      onEstadoRef.current?.(`sin configurar: falta ${faltan.join(', ')}`);
      return;
    }
    onEstadoRef.current?.('conectando…');
    let cancelado = false;
    let limpiar: (() => void) | undefined;
    let debounce: ReturnType<typeof setTimeout> | undefined;

    void import('@supabase/supabase-js').then(({ createClient }) => {
      if (cancelado) return;
      const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const channel = supabase
        .channel(canalInventario(tenantId), { config: { private: false } })
        .on('broadcast', { event: 'terreno' }, () => {
          // Varios cambios seguidos (p. ej. visitas que vencen juntas) = una sola lectura.
          clearTimeout(debounce);
          debounce = setTimeout(() => onCambioRef.current(), 300);
        })
        .subscribe((status, err) => {
          if (cancelado) return;
          setConectado(status === 'SUBSCRIBED');
          // Para diagnóstico en pantalla (?diag=1): estado, error y servidor (nunca la llave).
          const host = new URL(SUPABASE_URL).host;
          onEstadoRef.current?.(`${status}${err?.message ? ` · ${err.message}` : ''} · ${host}`);
        });
      limpiar = () => {
        void supabase.removeChannel(channel);
      };
    });

    return () => {
      cancelado = true;
      clearTimeout(debounce);
      limpiar?.();
      setConectado(false);
    };
  }, [tenantId]);

  return conectado;
}
