import { PDFDocument, PDFFont, PDFImage, PDFPage, rgb, StandardFonts } from 'pdf-lib';
import { Coordenada, TerrenoEstado } from '@/types';

/**
 * Cotización en PDF de un terreno (tamaño carta). Usa las fuentes estándar del
 * PDF (WinAnsi), así que el texto libre se limpia de caracteres que no caben.
 */

export interface DatosCotizacion {
  folio: number;
  fecha: Date;
  vigenciaDias: number;
  marca: { nombre: string; colorPrimario: string; emailContacto: string; whatsapp: string | null };
  logo: { data: Uint8Array; tipo: string } | null;
  asesor: { nombre: string; email: string };
  cliente: string | null;
  terreno: {
    proyecto: string;
    clave: string;
    areaM2: number;
    perimetroM: number;
    medidasLados: number[];
    ubicacion: Coordenada[];
    precioM2: number;
    estado: TerrenoEstado;
  };
  plan: { enganchePct: number; meses: number } | null;
}

export interface CalculoCotizacion {
  total: number;
  enganche: number | null;
  saldo: number | null;
  mensualidad: number | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function calcularCotizacion(areaM2: number, precioM2: number, plan: DatosCotizacion['plan']): CalculoCotizacion {
  const total = r2(areaM2 * precioM2);
  if (!plan) return { total, enganche: null, saldo: null, mensualidad: null };
  const enganche = r2((total * plan.enganchePct) / 100);
  const saldo = r2(total - enganche);
  return { total, enganche, saldo, mensualidad: plan.meses > 0 ? r2(saldo / plan.meses) : null };
}

/** Deja solo caracteres que las fuentes estándar del PDF pueden escribir. */
export function textoPdf(s: string): string {
  return s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .split('')
    .filter((c) => {
      const n = c.charCodeAt(0);
      return (n >= 0x20 && n <= 0x7e) || (n >= 0xa0 && n <= 0xff);
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

const ESTADO_TXT: Record<TerrenoEstado, string> = {
  libre: 'Disponible',
  en_visita: 'En visita',
  apartado: 'Apartado',
  vendido: 'Vendido',
};

function hexARgb(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const n = m ? parseInt(m[1], 16) : 0x059669;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const dinero = (n: number) => '$' + n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MXN';
const num = (n: number, d = 2) => n.toLocaleString('es-MX', { maximumFractionDigits: d });
const fechaLarga = (d: Date) =>
  d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City' });

export async function generarCotizacionPdf(d: DatosCotizacion): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(textoPdf(`Cotización ${d.terreno.clave} - ${d.marca.nombre}`));
  pdf.setAuthor(textoPdf(d.marca.nombre));
  pdf.setCreator('Terra');
  const page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const color = hexARgb(d.marca.colorPrimario);
  const gris = rgb(0.4, 0.4, 0.45);
  const negro = rgb(0.12, 0.12, 0.14);
  const M = 48;
  const W = 612 - M * 2;

  const t = (p: PDFPage, s: string, x: number, y: number, o: { f?: PDFFont; size?: number; c?: ReturnType<typeof rgb> } = {}) =>
    p.drawText(textoPdf(s), { x, y, font: o.f ?? font, size: o.size ?? 10, color: o.c ?? negro });
  const derecha = (s: string, xr: number, y: number, o: { f?: PDFFont; size?: number; c?: ReturnType<typeof rgb> } = {}) => {
    const f = o.f ?? font;
    const size = o.size ?? 10;
    t(page, s, xr - f.widthOfTextAtSize(textoPdf(s), size), y, o);
  };

  // Encabezado con el color de la marca.
  page.drawRectangle({ x: 0, y: 792 - 96, width: 612, height: 96, color });
  let xNombre = M;
  let logo: PDFImage | null = null;
  try {
    if (d.logo?.tipo === 'image/png') logo = await pdf.embedPng(d.logo.data);
    else if (d.logo?.tipo === 'image/jpeg') logo = await pdf.embedJpg(d.logo.data);
  } catch {
    logo = null; // un logo dañado no impide la cotización
  }
  if (logo) {
    const s = logo.scaleToFit(56, 56);
    page.drawImage(logo, { x: M, y: 792 - 48 - s.height / 2, width: s.width, height: s.height });
    xNombre = M + s.width + 12;
  }
  t(page, d.marca.nombre, xNombre, 792 - 54, { f: bold, size: 18, c: rgb(1, 1, 1) });
  derecha('COTIZACIÓN', 612 - M, 792 - 44, { f: bold, size: 14, c: rgb(1, 1, 1) });
  derecha(`Folio ${String(d.folio).padStart(6, '0')} · ${fechaLarga(d.fecha)}`, 612 - M, 792 - 62, { size: 9, c: rgb(1, 1, 1) });

  let y = 792 - 130;
  // Cliente y asesor.
  t(page, 'PARA', M, y, { f: bold, size: 8, c: gris });
  t(page, 'ASESOR', M + W / 2, y, { f: bold, size: 8, c: gris });
  y -= 15;
  t(page, d.cliente || 'Cliente', M, y, { f: bold, size: 12 });
  t(page, d.asesor.nombre, M + W / 2, y, { f: bold, size: 12 });
  y -= 14;
  t(page, d.asesor.email, M + W / 2, y, { size: 9, c: gris });

  // Datos del terreno y dibujo.
  y -= 34;
  page.drawLine({ start: { x: M, y: y + 14 }, end: { x: 612 - M, y: y + 14 }, thickness: 0.5, color: rgb(0.85, 0.85, 0.87) });
  t(page, 'TERRENO', M, y, { f: bold, size: 8, c: gris });
  y -= 22;
  t(page, d.terreno.clave, M, y, { f: bold, size: 22, c: color });
  y -= 16;
  t(page, d.terreno.proyecto, M, y, { size: 11, c: gris });
  y -= 26;
  const filas: [string, string][] = [
    ['Superficie', `${num(d.terreno.areaM2)} m²`],
    ['Perímetro', `${num(d.terreno.perimetroM)} m`],
    ['Medidas de los lados', d.terreno.medidasLados.map((m) => `${num(m, 1)} m`).join(' × ')],
    ['Estado al cotizar', ESTADO_TXT[d.terreno.estado]],
  ];
  for (const [k, v] of filas) {
    t(page, k, M, y, { size: 10, c: gris });
    t(page, v.length > 48 ? v.slice(0, 45) + '...' : v, M + 130, y, { size: 10 });
    y -= 17;
  }
  dibujarPoligono(page, d.terreno.ubicacion, { x: M + W - 160, y: y + 8, w: 160, h: 128 }, color);

  // Precio.
  y -= 24;
  page.drawLine({ start: { x: M, y: y + 14 }, end: { x: 612 - M, y: y + 14 }, thickness: 0.5, color: rgb(0.85, 0.85, 0.87) });
  t(page, 'PRECIO', M, y, { f: bold, size: 8, c: gris });
  y -= 20;
  const calc = calcularCotizacion(d.terreno.areaM2, d.terreno.precioM2, d.plan);
  const precio: [string, string, boolean][] = [
    ['Precio por m²', dinero(d.terreno.precioM2), false],
    [`Precio total (${num(d.terreno.areaM2)} m²)`, dinero(calc.total), true],
  ];
  if (d.plan && calc.enganche !== null && calc.saldo !== null) {
    precio.push([`Enganche (${num(d.plan.enganchePct)}%)`, dinero(calc.enganche), false]);
    precio.push(['Saldo', dinero(calc.saldo), false]);
    if (calc.mensualidad !== null) precio.push([`${d.plan.meses} mensualidades de`, dinero(calc.mensualidad), true]);
  }
  for (const [k, v, fuerte] of precio) {
    t(page, k, M, y, { size: fuerte ? 12 : 10, f: fuerte ? bold : font, c: fuerte ? negro : gris });
    derecha(v, 612 - M, y, { size: fuerte ? 12 : 10, f: fuerte ? bold : font });
    y -= fuerte ? 22 : 18;
  }

  // Vigencia y condiciones.
  y -= 14;
  const vence = new Date(d.fecha.getTime() + d.vigenciaDias * 86_400_000);
  page.drawRectangle({ x: M, y: y - 44, width: W, height: 58, color: rgb(0.96, 0.96, 0.97) });
  t(page, `Precios válidos hasta el ${fechaLarga(vence)} (${d.vigenciaDias} días).`, M + 12, y - 4, { f: bold, size: 10 });
  t(page, 'Cotización informativa: no aparta el terreno. La disponibilidad se confirma al momento del apartado.', M + 12, y - 20, { size: 8.5, c: gris });
  if (d.plan) t(page, 'Mensualidades sin intereses, sujetas a la aprobación del plan de pagos por la empresa.', M + 12, y - 33, { size: 8.5, c: gris });

  // Pie con contacto.
  const contacto = [d.marca.emailContacto, d.marca.whatsapp ? `WhatsApp +${d.marca.whatsapp.replace(/\D/g, '')}` : null]
    .filter(Boolean)
    .join('   ·   ');
  page.drawLine({ start: { x: M, y: 64 }, end: { x: 612 - M, y: 64 }, thickness: 0.5, color: rgb(0.85, 0.85, 0.87) });
  t(page, `${d.marca.nombre}   ·   ${contacto}`, M, 48, { size: 8.5, c: gris });

  return pdf.save();
}

function dibujarPoligono(
  page: PDFPage,
  ring: Coordenada[],
  caja: { x: number; y: number; w: number; h: number },
  color: ReturnType<typeof rgb>
) {
  if (ring.length < 3) return;
  const lat0 = ring.reduce((s, c) => s + c.lat, 0) / ring.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = ring.map((c) => c.lng * k);
  const ys = ring.map((c) => c.lat);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const esc = Math.min(caja.w / Math.max(maxX - minX, 1e-12), caja.h / Math.max(maxY - minY, 1e-12)) * 0.9;
  const offX = caja.x + (caja.w - (maxX - minX) * esc) / 2;
  const offY = caja.y + (caja.h - (maxY - minY) * esc) / 2;
  // drawSvgPath usa y hacia abajo desde el punto de origen dado.
  const pts = ring.map((_, i) => [(xs[i] - minX) * esc, (maxY - ys[i]) * esc]);
  const path = `M ${pts.map((p) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' L ')} Z`;
  page.drawSvgPath(path, {
    x: offX,
    y: offY + (maxY - minY) * esc,
    color,
    opacity: 0.18,
    borderColor: color,
    borderWidth: 1.5,
  });
}
