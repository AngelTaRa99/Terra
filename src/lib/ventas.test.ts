import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { calcularPlan, calendarioPagos, PlanVenta, VentaBody } from './ventas';
import { DatosVenta, generarComprobantePdf, generarContratoPdf } from './ventaPdf';
import { partirRenglones } from './pdf/base';

const plan = (r: ReturnType<typeof calcularPlan>): PlanVenta => {
  if ('error' in r) throw new Error(r.error);
  return r;
};

describe('calcularPlan', () => {
  it('de contado el enganche es el total y no hay mensualidades', () => {
    expect(calcularPlan(495000, 'contado')).toEqual({
      total: 495000, enganche: 495000, saldo: 0, meses: null, mensualidad: null, ultimaMensualidad: null, diaPago: null,
    });
  });

  it('a plazos la última mensualidad absorbe los centavos para cuadrar con el saldo', () => {
    const p = plan(calcularPlan(100000, 'plazos', 10000, 7, 15));
    expect(p.saldo).toBe(90000);
    expect(p.mensualidad).toBe(12857.14);
    expect(p.ultimaMensualidad).toBe(12857.16);
    expect(Math.round((p.mensualidad! * 6 + p.ultimaMensualidad!) * 100) / 100).toBe(90000);
  });

  it('rechaza un enganche que cubre todo el precio', () => {
    expect(calcularPlan(1000, 'plazos', 1000, 12, 5)).toHaveProperty('error');
  });
});

describe('calendarioPagos', () => {
  it('la primera mensualidad vence el día de pago del mes siguiente, en hora de México', () => {
    const p = plan(calcularPlan(12000, 'plazos', 0, 3, 10));
    // 31 de diciembre a las 23:30 de México (ya es 1 de enero en UTC).
    const pagos = calendarioPagos(p, new Date('2027-01-01T05:30:00Z'));
    expect(pagos.map((x) => x.fecha.toISOString().slice(0, 10))).toEqual(['2027-01-10', '2027-02-10', '2027-03-10']);
    expect(pagos.map((x) => x.saldoDespues)).toEqual([8000, 4000, 0]);
  });

  it('de contado no hay calendario', () => {
    expect(calendarioPagos(plan(calcularPlan(5000, 'contado')), new Date())).toEqual([]);
  });
});

describe('VentaBody', () => {
  const base = {
    proyecto_id: '11111111-1111-4111-8111-111111111111',
    id_terreno: 'LS-001',
    comprador: { nombre: 'José Pérez', telefono: '(81) 1234-5678', domicilio: 'Av. Siempre Viva 742, Monterrey' },
    forma_pago: 'plazos',
    enganche: 1000,
    meses: 12,
    dia_pago: 5,
  };

  it('limpia el teléfono y deja vacíos como null', () => {
    const r = VentaBody.parse({ ...base, comprador: { ...base.comprador, email: '', identificacion: '  ' } });
    expect(r.comprador.telefono).toBe('8112345678');
    expect(r.comprador.email).toBeNull();
    expect(r.comprador.identificacion).toBeNull();
    expect(r.beneficiario).toBeNull();
  });

  it('a plazos exige meses y día de pago', () => {
    const r = VentaBody.safeParse({ ...base, dia_pago: undefined });
    expect(r.success).toBe(false);
  });

  it('rechaza un teléfono corto y un día de pago 31', () => {
    expect(VentaBody.safeParse({ ...base, comprador: { ...base.comprador, telefono: '12345' } }).success).toBe(false);
    expect(VentaBody.safeParse({ ...base, dia_pago: 31 }).success).toBe(false);
  });
});

const datos = (extra: Partial<DatosVenta> = {}): DatosVenta => ({
  folio: 7,
  fecha: new Date('2026-12-08T18:00:00Z'),
  estado: 'activa',
  marca: { nombre: 'Inmobiliaria Peñasco', colorPrimario: '#059669', emailContacto: 'ventas@p.mx', whatsapp: '528112345678' },
  logo: null,
  vendedor: { nombre: 'Ana Núñez', email: 'ana@p.mx' },
  terreno: {
    proyecto: 'Lomas del Sol', clave: 'LS-001', areaM2: 450, perimetroM: 90, medidasLados: [15, 30, 15, 30],
    ubicacion: [{ lat: 25.7, lng: -100.4 }, { lat: 25.7, lng: -100.3999 }, { lat: 25.7003, lng: -100.3999 }, { lat: 25.7003, lng: -100.4 }],
    precioM2: 1100,
  },
  comprador: {
    nombre: 'José Pérez “Pepe” Ñúñez', telefono: '8112345678', email: 'jose@x.mx',
    domicilio: 'Av. Siempre Viva 742, Col. Centro, Monterrey, N.L.', identificacion: 'INE 1234567890', ocupacion: 'Ingeniero',
  },
  beneficiario: { nombre: 'María López', parentesco: 'Esposa', telefono: '8187654321' },
  formaPago: 'plazos',
  plan: plan(calcularPlan(495000, 'plazos', 99000, 36, 10)),
  notas: 'Incluye barda perimetral. 😀',
  ...extra,
});

describe('PDF de la venta', () => {
  it('el contrato a plazos trae anexos de croquis y calendario', async () => {
    const doc = await PDFDocument.load(await generarContratoPdf(datos()));
    // Contrato (1-2 hojas) + croquis + calendario de 36 pagos.
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(3);
    expect(doc.getTitle()).toContain('Contrato de compraventa LS-001');
  });

  it('el contrato de contado sin beneficiario no lleva calendario', async () => {
    const conPlazos = await PDFDocument.load(await generarContratoPdf(datos()));
    const contado = await PDFDocument.load(
      await generarContratoPdf(datos({ formaPago: 'contado', plan: plan(calcularPlan(495000, 'contado')), beneficiario: null }))
    );
    expect(contado.getPageCount()).toBeLessThan(conPlazos.getPageCount());
  });

  it('un calendario de 360 meses ocupa varias hojas sin romperse', async () => {
    const doc = await PDFDocument.load(await generarContratoPdf(datos({ plan: plan(calcularPlan(495000, 'plazos', 0.01, 360, 1)) })));
    expect(doc.getPageCount()).toBeGreaterThan(8);
  });

  it('el comprobante es de una hoja, también cancelado', async () => {
    const doc = await PDFDocument.load(await generarComprobantePdf(datos({ estado: 'cancelada' })));
    expect(doc.getPageCount()).toBe(1);
  });
});

describe('partirRenglones', () => {
  it('no corta palabras y respeta el ancho', async () => {
    const pdf = await PDFDocument.create();
    const { StandardFonts } = await import('pdf-lib');
    const f = await pdf.embedFont(StandardFonts.Helvetica);
    const r = partirRenglones('uno dos tres cuatro cinco seis siete ocho nueve diez', f, 10, 60);
    expect(r.length).toBeGreaterThan(1);
    for (const l of r) expect(f.widthOfTextAtSize(l, 10)).toBeLessThanOrEqual(60);
    expect(r.join(' ')).toBe('uno dos tres cuatro cinco seis siete ocho nueve diez');
  });
});
