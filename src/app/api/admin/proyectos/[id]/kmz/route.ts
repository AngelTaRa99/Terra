import { NextResponse } from 'next/server';
import { importarProyecto } from '@/lib/db/admin';
import { archivoDe, fail, requireAdmin, Uuid } from '@/lib/adminAuth';
import { ArchivoInvalido, leerKmz } from '@/lib/kmzImport';

/**
 * Actualiza un proyecto con un KMZ nuevo: cambia la geometría de los terrenos
 * que siguen, agrega los nuevos y quita los que ya no vienen solo si están libres.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, res } = await requireAdmin();
  if (res) return res;
  const { id } = await params;
  if (!Uuid.safeParse(id).success) return fail('Proyecto no encontrado', 404);
  const subida = await archivoDe(request);
  if (!subida) return fail('Elige un archivo KMZ o KML.', 400);
  try {
    const { terrenos, avisos } = await leerKmz(subida.bytes);
    const r = await importarProyecto({ tenantId: session.tenantId, proyectoId: id, terrenos });
    if (r.tipo !== 'ok') return fail('Proyecto no encontrado', 404);
    return NextResponse.json({ comparacion: r.comparacion, avisos });
  } catch (err) {
    if (err instanceof ArchivoInvalido) return fail(err.message, 400);
    console.error('[admin/proyectos/kmz]', err);
    return fail('No se pudo actualizar el proyecto.', 500);
  }
}
