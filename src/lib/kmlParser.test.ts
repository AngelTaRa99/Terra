// @vitest-environment jsdom
import { readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { parseKmlText } from './kmlParser';

const kml = (placemarks: string) => `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>${placemarks}</Document></kml>`;

// Polígono de topógrafo sin área ni precio en la descripción, con anillo cerrado.
const SURVEY = kml(`
  <Placemark>
    <name>L-01</name>
    <description>Lote 1, manzana 4</description>
    <Polygon><outerBoundaryIs><LinearRing><coordinates>
      -100.3100,25.6800,0 -100.3098,25.6800,0 -100.3098,25.6802,0 -100.3100,25.6802,0 -100.3100,25.6800,0
    </coordinates></LinearRing></outerBoundaryIs>
    <innerBoundaryIs><LinearRing><coordinates>
      -100.30995,25.68005,0 -100.30985,25.68005,0 -100.30985,25.68015,0 -100.30995,25.68005,0
    </coordinates></LinearRing></innerBoundaryIs></Polygon>
  </Placemark>`);

describe('parseKmlText', () => {
  it('calcula área y perímetro desde la geometría aunque la descripción no los traiga', () => {
    const [t] = parseKmlText(SURVEY);
    expect(t.id_terreno).toBe('L-01');
    expect(t.area_m2).toBeGreaterThan(400);
    expect(t.area_m2).toBeLessThan(500);
    expect(t.perimetro).toBeGreaterThan(80);
    expect(t.precio_metro_cuadrado).toBe(0);
    expect(t.estado).toBe('libre');
  });

  it('quita el punto de cierre: 4 vértices y 4 lados, ninguno de 0 m', () => {
    const [t] = parseKmlText(SURVEY);
    expect(t.ubicacion).toHaveLength(4);
    expect(t.medidas_lados).toHaveLength(4);
    expect(Math.min(...t.medidas_lados)).toBeGreaterThan(0);
  });

  it('usa el anillo exterior e ignora los huecos', () => {
    const [t] = parseKmlText(SURVEY);
    expect(t.ubicacion[0]).toEqual({ lat: 25.68, lng: -100.31 });
  });

  it('no toma el área del texto de la descripción', () => {
    const [t] = parseKmlText(
      kml(`<Placemark><name>X</name><description>Vendido | 9999 m² | $1,250.50/m²</description>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>
          -100.3100,25.6800 -100.3098,25.6800 -100.3098,25.6802 -100.3100,25.6802 -100.3100,25.6800
        </coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`)
    );
    expect(t.area_m2).not.toBe(9999);
    expect(t.precio_metro_cuadrado).toBe(1250.5);
    expect(t.estado).toBe('vendido');
  });

  it('descarta placemarks sin nombre o con menos de 3 vértices', () => {
    const out = parseKmlText(
      kml(`
        <Placemark><name>P</name><Point><coordinates>-100.31,25.68</coordinates></Point></Placemark>
        <Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>
          -100.31,25.68 -100.30,25.68 -100.30,25.69 -100.31,25.68
        </coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`)
    );
    expect(out).toHaveLength(0);
  });

  it.each(['altavista', 'bosques', 'campestre'])('procesa el KML de ejemplo %s', (name) => {
    const xml = readFileSync(path.join(__dirname, '../../public', `${name}.kml`), 'utf-8');
    const terrenos = parseKmlText(xml);
    expect(terrenos.length).toBeGreaterThan(0);
    for (const t of terrenos) {
      expect(t.area_m2).toBeGreaterThan(0);
      expect(Math.min(...t.medidas_lados)).toBeGreaterThan(0);
      expect(t.medidas_lados).toHaveLength(t.ubicacion.length);
    }
  });
});
