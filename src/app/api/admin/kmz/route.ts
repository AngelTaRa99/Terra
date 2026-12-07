import { NextResponse } from 'next/server';
import { compararImportacion } from '@/lib/db/admin';
import { archivoDe, fail, requireAdmin, Uuid } from '@/lib/adminAuth';
import { ArchivoInvalido, leerKmz } from '@/lib/kmzImport';

/**
 * Vista previa de un KMZ/KML: lo lee en el servidor y dice qué terrenos trae y,
 * si se indica proyecto_id, qué cambiaría en ese proyecto. No guarda nada.
 */
export async function POST(request: Request) {
  const { session, res } = await requireAdmin();
  if (res) return res;
  const subida = await archivoDe(request);
  if (!subida) return fail('Elige un archivo KMZ o KML.', 400);
  const pid = subida.form.get('proyecto_id');
  const proyectoId = typeof pid === 'string' && pid ? pid : null;
  if (proyectoId && !Uuid.safeParse(proyectoId).success) return fail('Proyecto no encontrado', 404);

  try {
    const { terrenos, avisos } = await leerKmz(subida.bytes);
    const comparacion = await compararImportacion(session.tenantId, proyectoId, terrenos);
    if (!comparacion) return fail('Proyecto no encontrado', 404);
    return NextResponse.json({
      terrenos: terrenos.map((t) => ({
        clave: t.clave, area_m2: t.area_m2, precio_m2: t.precio_m2, estado: t.estado, ubicacion: t.ubicacion,
      })),
      avisos,
      comparacion,
    });
  } catch (err) {
    if (err instanceof ArchivoInvalido) return fail(err.message, 400);
    console.error('[admin/kmz]', err);
    return fail('No se pudo leer el archivo.', 400);
  }
}
