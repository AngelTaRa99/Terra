import { Coordenada, Proyecto, Terreno, TerrenoEstado } from '@/types';
import { ringMetrics } from '@/lib/geo';
import JSZip from 'jszip';

function parseEstado(desc: string): TerrenoEstado {
  if (/\bvendido\b/i.test(desc)) return 'vendido';
  if (/\bapartado\b/i.test(desc)) return 'apartado';
  if (/\bvisita\b/i.test(desc)) return 'en_visita';
  return 'libre';
}

function parsePrice(desc: string): number {
  const m = desc.match(/\$\s*([\d,.]+)\s*\//);
  return m ? parseFloat(m[1].replace(/,/g, '')) : 0;
}

function coordStringToLatLng(coordStr: string): Coordenada[] {
  return coordStr
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((tuple) => {
      const [lng, lat] = tuple.split(',').map(Number);
      return { lat, lng };
    });
}

function getTagText(el: Element, tagName: string): string {
  const ns = el.getElementsByTagNameNS('*', tagName);
  return ns.length > 0 ? ns[0].textContent ?? '' : '';
}

function getFirstTag(el: Element, tagName: string): Element | null {
  const ns = el.getElementsByTagNameNS('*', tagName);
  return ns.length > 0 ? ns[0] : null;
}

/** Anillo exterior del polígono; si no hay outerBoundaryIs usa el primer <coordinates>. */
function getOuterCoordinates(pm: Element): string | null {
  const outer = getFirstTag(pm, 'outerBoundaryIs') ?? pm;
  return getFirstTag(outer, 'coordinates')?.textContent ?? null;
}

/**
 * Convierte un KML en terrenos. Área, perímetro y lados salen de la geometría;
 * de la descripción solo se toman estado y precio por m² (opcionales).
 */
export function parseKmlText(xml: string): Terreno[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'text/xml');
  const placemarks = Array.from(doc.getElementsByTagNameNS('*', 'Placemark'));
  const terrenos: Terreno[] = [];

  for (const pm of placemarks) {
    const id_terreno = getTagText(pm, 'name').trim();
    const desc = getTagText(pm, 'description');
    const coordText = getOuterCoordinates(pm);
    if (!id_terreno || !coordText) continue;
    const metrics = ringMetrics(coordStringToLatLng(coordText));
    if (metrics.ubicacion.length < 3) continue;

    terrenos.push({
      id_terreno,
      proyecto_id: '',
      ...metrics,
      precio_metro_cuadrado: parsePrice(desc),
      estado: parseEstado(desc),
    });
  }

  return terrenos;
}

async function loadKmlText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}`);

  if (/\.kmz$/i.test(url)) {
    const zip = await JSZip.loadAsync(await res.arrayBuffer());
    const entry = Object.values(zip.files).find(
      (f) => !f.dir && /\.kml$/i.test(f.name)
    );
    if (!entry) throw new Error(`KMZ ${url} has no KML entry`);
    return entry.async('text');
  }

  return res.text();
}

export async function fetchKmlAsProyecto(url: string, proyectoId?: string): Promise<Proyecto | null> {
  try {
    const xml = await loadKmlText(url);
    const terrenos = parseKmlText(xml).map((t) => ({
      ...t,
      proyecto_id: proyectoId ?? t.proyecto_id,
    }));
    if (terrenos.length === 0) return null;

    const lats = terrenos.flatMap((t) => t.ubicacion.map((c) => c.lat));
    const lngs = terrenos.flatMap((t) => t.ubicacion.map((c) => c.lng));

    return {
      id: proyectoId ?? url,
      nombre: url.split('/').pop()?.replace(/\.kml$/, '').replace(/^./, (c) => c.toUpperCase()) ?? 'Proyecto',
      archivo_kmz_url: url.replace(/\.kml$/, '.kmz'),
      coordenadas_centro: {
        lat: (Math.min(...lats) + Math.max(...lats)) / 2,
        lng: (Math.min(...lngs) + Math.max(...lngs)) / 2,
      },
      terrenos,
    };
  } catch {
    return null;
  }
}
