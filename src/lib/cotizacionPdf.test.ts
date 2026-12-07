import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { calcularCotizacion, DatosCotizacion, generarCotizacionPdf, textoPdf } from './cotizacionPdf';

// PNG de 1x1 px.
const PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0)
);

const datos = (extra: Partial<DatosCotizacion> = {}): DatosCotizacion => ({
  folio: 42,
  fecha: new Date('2026-12-07T18:00:00Z'),
  vigenciaDias: 7,
  marca: { nombre: 'Inmobiliaria Peñasco', colorPrimario: '#059669', emailContacto: 'ventas@p.mx', whatsapp: '528112345678' },
  logo: null,
  asesor: { nombre: 'Ana Núñez', email: 'ana@p.mx' },
  cliente: 'José Pérez',
  terreno: {
    proyecto: 'Lomas del Sol', clave: 'LS-001', areaM2: 450, perimetroM: 90, medidasLados: [15, 30, 15, 30],
    ubicacion: [{ lat: 25.7, lng: -100.4 }, { lat: 25.7, lng: -100.3999 }, { lat: 25.7003, lng: -100.3999 }, { lat: 25.7003, lng: -100.4 }],
    precioM2: 1100, estado: 'libre',
  },
  plan: { enganchePct: 20, meses: 24 },
  ...extra,
});

describe('calcularCotizacion', () => {
  it('total, enganche, saldo y mensualidad redondeados a centavos', () => {
    expect(calcularCotizacion(450, 1100, { enganchePct: 20, meses: 24 })).toEqual({
      total: 495000, enganche: 99000, saldo: 396000, mensualidad: 16500,
    });
    expect(calcularCotizacion(333.33, 1000.01, { enganchePct: 15, meses: 7 }).mensualidad).toBe(40476.19);
    expect(calcularCotizacion(100, 10, null)).toEqual({ total: 1000, enganche: null, saldo: null, mensualidad: null });
  });
});

describe('textoPdf', () => {
  it('conserva acentos y ñ, cambia comillas tipográficas y quita lo que no cabe', () => {
    expect(textoPdf('José “Pepe” Núñez – 😀 m² 中')).toBe('José "Pepe" Núñez - m²');
    expect(textoPdf('Línea 1\nLínea\t2')).toBe('Línea 1 Línea 2');
  });
});

describe('generarCotizacionPdf', () => {
  it('genera un PDF de una página con y sin logo y plan', async () => {
    for (const d of [datos(), datos({ logo: { data: PNG, tipo: 'image/png' }, plan: null, cliente: null }), datos({ logo: { data: new Uint8Array([1, 2, 3]), tipo: 'image/png' } })]) {
      const bytes = await generarCotizacionPdf(d);
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBe(1);
      expect(doc.getTitle()).toContain('LS-001');
    }
  });
});
