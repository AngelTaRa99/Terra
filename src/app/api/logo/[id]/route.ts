import { getLogo } from '@/lib/db/repo';
import { TenantIdSchema } from '@/lib/marcas';

/** Logo subido de una marca. Con ?v=<versión> se cachea un año (la versión cambia con cada logo). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!TenantIdSchema.safeParse(id).success) return new Response('No encontrado', { status: 404 });
  const logo = await getLogo(id);
  if (!logo) return new Response('No encontrado', { status: 404 });
  const v = new URL(request.url).searchParams.get('v');
  return new Response(new Uint8Array(logo.data), {
    headers: {
      'Content-Type': logo.tipo,
      'Cache-Control': v === String(logo.version) ? 'public, max-age=31536000, immutable' : 'public, max-age=60',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
