import { Coordenada, Terreno, TerrenoEstado } from '@/types';
import { ringMetrics } from '@/lib/geo';
import JSZip from 'jszip';
import { DOMParser } from '@xmldom/xmldom';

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
  // xmldom no resuelve entidades externas (sin XXE) y funciona en Node.
  const doc = new DOMParser({ onError: () => {} }).parseFromString(xml, 'text/xml');
  const placemarks = Array.from(doc.getElementsByTagNameNS('*', 'Placemark')) as unknown as Element[];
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
      visita_expira_at: null,
    });
  }

  return terrenos;
}

/** Extrae el primer .kml de un KMZ (zip). */
export async function kmzToKmlText(data: ArrayBuffer | Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(data);
  const entry = Object.values(zip.files).find((f) => !f.dir && /\.kml$/i.test(f.name));
  if (!entry) throw new Error('El KMZ no contiene un archivo KML');
  return entry.async('text');
}
