'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  { href: '/admin', label: 'Resumen' },
  { href: '/admin/proyectos', label: 'Proyectos y precios' },
  { href: '/admin/usuarios', label: 'Usuarios' },
  { href: '/admin/ventas', label: 'Ventas' },
  { href: '/admin/prospectos', label: 'Prospectos' },
  { href: '/admin/bitacora', label: 'Bitácora' },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Panel" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
      {ITEMS.map((it) => {
        const activo = it.href === '/admin' ? path === '/admin' : path.startsWith(it.href);
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={activo ? 'page' : undefined}
            className={`whitespace-nowrap rounded-full px-4 py-2 text-xs font-medium transition-colors ${
              activo ? 'text-white' : 'text-gray-600 hover:bg-white'
            }`}
            style={activo ? { backgroundColor: 'var(--color-primary)' } : undefined}
          >
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
