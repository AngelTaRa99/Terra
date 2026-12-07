import JSZip from 'jszip';
import { parseKmlText } from '@/lib/kmlParser';
import { Terreno } from '@/types';

/**
 * Lectura segura de un KMZ/KML subido desde el panel. Vercel corta los cuerpos
 * de más de 4.5 MB, así que el límite de subida queda debajo. El KML dentro del
 * KMZ se limita por tamaño descomprimido para frenar "bombas zip".
 */
export const KMZ_LIMITES = {
  subidaBytes: 4 * 1024 * 1024,
  kmlBytes: 25 * 1024 * 1024,
  terrenos: 5000,
  puntosPorTerreno: 2000,
};

export class ArchivoInvalido extends Error {}

export interface TerrenoImportado {
  clave: string;
  ubicacion: Terreno['ubicacion'];
  area_m2: number;
  perimetro: number;
  medidas_lados: number[];
  precio_m2: number;
  estado: Terreno['estado'];
}

export interface LecturaKmz {
  terrenos: TerrenoImportado[];
  avisos: string[];
}

function esZip(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

async function kmlDeZip(bytes: Uint8Array): Promise<string> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new ArchivoInvalido('El archivo no es un KMZ válido.');
  }
  const kmls = Object.values(zip.files).filter((f) => !f.dir && /\.kml$/i.test(f.name));
  if (kmls.length === 0) throw new ArchivoInvalido('El KMZ no contiene ningún archivo KML.');
  // Google Earth guarda el principal como doc.kml; si no, el primero.
  const entry = kmls.find((f) => /(^|\/)doc\.kml$/i.test(f.name)) ?? kmls[0];
  // Tamaño declarado en el zip (puede mentir: se vuelve a medir al leer).
  const declarado = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
  if (declarado !== undefined && declarado > KMZ_LIMITES.kmlBytes) {
    throw new ArchivoInvalido('El KML dentro del KMZ es demasiado grande.');
  }
  const texto = await entry.async('string');
  if (texto.length > KMZ_LIMITES.kmlBytes) throw new ArchivoInvalido('El KML dentro del KMZ es demasiado grande.');
  return texto;
}

/** Lee un KMZ o KML y devuelve los terrenos válidos con avisos legibles. */
export async function leerKmz(datos: ArrayBuffer | Uint8Array): Promise<LecturaKmz> {
  const bytes = datos instanceof Uint8Array ? datos : new Uint8Array(datos);
  if (bytes.length === 0) throw new ArchivoInvalido('El archivo está vacío.');
  if (bytes.length > KMZ_LIMITES.subidaBytes) {
    throw new ArchivoInvalido('El archivo pesa más de 4 MB. Quita imágenes o capas que no sean los terrenos.');
  }
  const xml = esZip(bytes) ? await kmlDeZip(bytes) : new TextDecoder().decode(bytes);
  if (!/<kml[\s>]/i.test(xml)) throw new ArchivoInvalido('El archivo no parece un KML ni un KMZ.');
  if (/<!ENTITY/i.test(xml)) throw new ArchivoInvalido('El KML trae entidades XML; no se aceptan por seguridad.');

  const avisos: string[] = [];
  const crudos = parseKmlText(xml);
  if (crudos.length > KMZ_LIMITES.terrenos) {
    throw new ArchivoInvalido(`El archivo trae ${crudos.length} terrenos; el máximo es ${KMZ_LIMITES.terrenos}.`);
  }

  const vistos = new Set<string>();
  const terrenos: TerrenoImportado[] = [];
  const duplicados: string[] = [];
  const invalidos: string[] = [];
  for (const t of crudos) {
    const clave = t.id_terreno.trim().slice(0, 50);
    if (vistos.has(clave)) {
      duplicados.push(clave);
      continue;
    }
    const fueraDeRango = t.ubicacion.some(
      (c) => Math.abs(c.lat) > 90 || Math.abs(c.lng) > 180
    );
    if (fueraDeRango || !(t.area_m2 > 0) || t.ubicacion.length > KMZ_LIMITES.puntosPorTerreno) {
      invalidos.push(clave);
      continue;
    }
    vistos.add(clave);
    terrenos.push({
      clave,
      ubicacion: t.ubicacion,
      area_m2: t.area_m2,
      perimetro: t.perimetro,
      medidas_lados: t.medidas_lados,
      precio_m2: t.precio_metro_cuadrado,
      estado: t.estado,
    });
  }
  if (duplicados.length) {
    avisos.push(`Claves repetidas, se usó solo la primera: ${resumirLista(duplicados)}.`);
  }
  if (invalidos.length) {
    avisos.push(`Polígonos con coordenadas inválidas o área cero, se omitieron: ${resumirLista(invalidos)}.`);
  }
  if (terrenos.length === 0) {
    throw new ArchivoInvalido(
      'No se encontró ningún terreno. Cada terreno debe ser un polígono con nombre (la clave, p. ej. ALT-001).'
    );
  }
  return { terrenos, avisos };
}

export function resumirLista(xs: string[], max = 8): string {
  return xs.length <= max ? xs.join(', ') : `${xs.slice(0, max).join(', ')} y ${xs.length - max} más`;
}

/** "Lomas del Valle 2" -> "lomas-del-valle-2" (formato que exige la tabla proyectos). */
export function slugDe(nombre: string): string {
  const s = nombre
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/g, '');
  return s || 'proyecto';
}
