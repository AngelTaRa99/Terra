import Link from 'next/link';
import { CambiarPassword } from '@/components/CambiarPassword';
import { sesionSuper } from '@/lib/superAuth';

export default async function SuperCuentaPage() {
  const session = await sesionSuper();
  if (!session) return null;
  return (
    <div className="max-w-sm">
      <Link href="/superadmin" className="text-xs font-medium text-gray-500 hover:text-gray-700">← Marcas</Link>
      <h1 className="mt-2 text-xl font-bold text-gray-800">Mi contraseña</h1>
      <p className="mt-1 text-xs text-gray-500">{session.email}</p>
      <CambiarPassword endpoint="/api/superadmin/password" minimo={10} />
    </div>
  );
}
