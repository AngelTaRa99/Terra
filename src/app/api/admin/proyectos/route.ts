import { NextResponse } from 'next/server';
import { z } from 'zod';
import { importarProyecto, listProyectosAdmin } from '@/lib/db/admin';
import { archivoDe, fail, requireAdmin } from '@/lib/adminAuth';
import { ArchivoInvalido, leerKmz, slugDe } from '@/lib/kmzImport';

export async function GET() {
  const { session, res } = await requireAdmin();
  if (res) return res;
  return NextResponse.json(await listProyectosAdmin(session.tenantId), { headers: { 'Cache-Control': 'no-store' } });
}

const Campos = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre del proyecto.').max(255),
  publicar: z.enum(['true', 'false']).default('false'),
});

/** Crea un proyecto desde un KMZ/KML (multipart: archivo, nombre, publicar). */
export async function POST(request: Request) {
  const { session, res } = await requireAdmin();
  if (res) return res;
  const subida = await archivoDe(request);
  if (!subida) return fail('Elige un archivo KMZ o KML.', 400);
  const campos = Campos.safeParse({
    nombre: subida.form.get('nombre') ?? '',
    publicar: subida.form.get('publicar') ?? undefined,
  });
  if (!campos.success) return fail(campos.error.issues[0]?.message ?? 'Datos inválidos', 400);

  try {
    const { terrenos, avisos } = await leerKmz(subida.bytes);
    const base = slugDe(campos.data.nombre);
    // Si el slug ya existe en la marca, se prueba base-2, base-3...
    for (let i = 1; i <= 20; i++) {
      const slug = i === 1 ? base : `${base.slice(0, 96)}-${i}`;
      const r = await importarProyecto({
        tenantId: session.tenantId,
        proyectoId: null,
        nombre: campos.data.nombre,
        slug,
        publicar: campos.data.publicar === 'true',
        terrenos,
      });
      if (r.tipo === 'ok') {
        return NextResponse.json({ id: r.proyectoId, slug, terrenos: terrenos.length, avisos }, { status: 201 });
      }
    }
    return fail('Ya hay demasiados proyectos con ese nombre.', 409);
  } catch (err) {
    if (err instanceof ArchivoInvalido) return fail(err.message, 400);
    console.error('[admin/proyectos]', err);
    return fail('No se pudo guardar el proyecto.', 500);
  }
}
