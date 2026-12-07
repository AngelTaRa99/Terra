import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { ArchivoInvalido, KMZ_LIMITES, leerKmz, resumirLista, slugDe } from './kmzImport';

const pm = (name: string, coords: string, desc = '') =>
  `<Placemark><name>${name}</name><description>${desc}</description><Polygon><outerBoundaryIs><LinearRing><coordinates>${coords}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`;
const CUADRO = '-100.3,25.6,0 -100.2999,25.6,0 -100.2999,25.6001,0 -100.3,25.6001,0 -100.3,25.6,0';
const kml = (...pms: string[]) =>
  `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${pms.join('')}</Document></kml>`;
const bytes = (s: string) => new TextEncoder().encode(s);

async function kmz(files: Record<string, string>) {
  const zip = new JSZip();
  for (const [n, c] of Object.entries(files)) zip.file(n, c);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

describe('leerKmz', () => {
  it('lee un KML con estado y precio de la descripción', async () => {
    const r = await leerKmz(bytes(kml(pm('A-1', CUADRO, 'Vendido | $850/m²'), pm('A-2', CUADRO))));
    expect(r.terrenos.map((t) => [t.clave, t.estado, t.precio_m2])).toEqual([
      ['A-1', 'vendido', 850],
      ['A-2', 'libre', 0],
    ]);
    expect(r.terrenos[0].ubicacion).toHaveLength(4);
    expect(r.terrenos[0].area_m2).toBeGreaterThan(0);
    expect(r.avisos).toEqual([]);
  });

  it('lee un KMZ y prefiere doc.kml', async () => {
    const data = await kmz({ 'otro.kml': kml(pm('X-1', CUADRO)), 'doc.kml': kml(pm('D-1', CUADRO)) });
    expect((await leerKmz(data)).terrenos.map((t) => t.clave)).toEqual(['D-1']);
  });

  it('avisa de claves repetidas y polígonos inválidos', async () => {
    const r = await leerKmz(bytes(kml(pm('A-1', CUADRO), pm('A-1', CUADRO), pm('B-1', '-100,95 -100.1,95 -100.1,95.1'))));
    expect(r.terrenos.map((t) => t.clave)).toEqual(['A-1']);
    expect(r.avisos.join(' ')).toMatch(/repetidas.*A-1/);
    expect(r.avisos.join(' ')).toMatch(/inválidas.*B-1/);
  });

  it('rechaza archivos vacíos, sin KML, sin terrenos, con entidades o demasiado grandes', async () => {
    await expect(leerKmz(new Uint8Array())).rejects.toThrow(ArchivoInvalido);
    await expect(leerKmz(await kmz({ 'foto.png': 'x' }))).rejects.toThrow(/no contiene/);
    await expect(leerKmz(bytes(kml()))).rejects.toThrow(/ningún terreno/);
    await expect(leerKmz(bytes('<html>hola</html>'))).rejects.toThrow(/no parece/);
    await expect(
      leerKmz(bytes(`<?xml version="1.0"?><!DOCTYPE kml [<!ENTITY x SYSTEM "file:///etc/passwd">]><kml>&x;</kml>`))
    ).rejects.toThrow(/entidades/);
    await expect(leerKmz(new Uint8Array(KMZ_LIMITES.subidaBytes + 1))).rejects.toThrow(/4 MB/);
    await expect(leerKmz(bytes('PK\u0003\u0004basura'))).rejects.toThrow(/KMZ válido/);
  });

  it('frena un zip cuyo KML descomprimido excede el límite', async () => {
    const enorme = kml(pm('A-1', CUADRO)) + ' '.repeat(KMZ_LIMITES.kmlBytes + 10);
    const data = await kmz({ 'doc.kml': enorme });
    expect(data.length).toBeLessThan(KMZ_LIMITES.subidaBytes);
    await expect(leerKmz(data)).rejects.toThrow(/demasiado grande/);
  });
});

describe('slugDe', () => {
  it('quita acentos y símbolos', () => {
    expect(slugDe('Lomas del Señorío 2ª Etapa')).toBe('lomas-del-senorio-2a-etapa');
    expect(slugDe('  ¡¡ ')).toBe('proyecto');
    expect(slugDe('a'.repeat(150))).toHaveLength(100);
  });
  it('resumirLista corta listas largas', () => {
    expect(resumirLista(['a', 'b'])).toBe('a, b');
    expect(resumirLista(Array.from({ length: 10 }, (_, i) => `t${i}`), 3)).toBe('t0, t1, t2 y 7 más');
  });
});
