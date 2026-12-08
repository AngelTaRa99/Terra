import { PDFDocument, PDFFont, PDFImage, PDFPage, rgb, RGB, StandardFonts } from 'pdf-lib';
import { Coordenada } from '@/types';

/**
 * Piezas comunes de los PDF (cotización, contrato y comprobante): tamaño carta,
 * fuentes estándar (WinAnsi) y un "lápiz" que lleva la posición vertical,
 * parte los párrafos en renglones y agrega páginas cuando se acaba el espacio.
 */

export const CARTA: [number, number] = [612, 792];
export const MARGEN = 48;
export const GRIS = rgb(0.4, 0.4, 0.45);
export const NEGRO = rgb(0.12, 0.12, 0.14);
export const LINEA = rgb(0.85, 0.85, 0.87);
export const BLANCO = rgb(1, 1, 1);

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

export function hexARgb(hex: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const n = m ? parseInt(m[1], 16) : 0x059669;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export const dinero = (n: number) =>
  '$' + n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MXN';
export const num = (n: number, d = 2) => n.toLocaleString('es-MX', { maximumFractionDigits: d });
export const fechaLarga = (d: Date) =>
  d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City' });
export const fechaCorta = (d: Date) =>
  d.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Mexico_City' });
export const folioTxt = (folio: number) => String(folio).padStart(6, '0');

/** Parte un texto en renglones que caben en `ancho` puntos. */
export function partirRenglones(texto: string, font: PDFFont, size: number, ancho: number): string[] {
  const palabras = textoPdf(texto).split(' ').filter(Boolean);
  const out: string[] = [];
  let actual = '';
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (font.widthOfTextAtSize(prueba, size) <= ancho || !actual) {
      actual = prueba;
    } else {
      out.push(actual);
      actual = p;
    }
  }
  if (actual) out.push(actual);
  return out;
}

export interface Marca {
  nombre: string;
  colorPrimario: string;
  emailContacto: string;
  whatsapp: string | null;
}

type Estilo = { f?: PDFFont; size?: number; c?: RGB };

export class Lapiz {
  page!: PDFPage;
  y = 0;
  readonly ancho = CARTA[0] - MARGEN * 2;
  private paginas = 0;

  private constructor(
    readonly pdf: PDFDocument,
    readonly font: PDFFont,
    readonly bold: PDFFont,
    readonly color: RGB,
    private readonly pie: string,
    private readonly encabezadoContinuo: string
  ) {}

  static async crear(o: { titulo: string; autor: string; color: string; pie: string; encabezadoContinuo: string }) {
    const pdf = await PDFDocument.create();
    pdf.setTitle(textoPdf(o.titulo));
    pdf.setAuthor(textoPdf(o.autor));
    pdf.setCreator('Terra');
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    return new Lapiz(pdf, font, bold, hexARgb(o.color), o.pie, o.encabezadoContinuo);
  }

  /** Página nueva. La primera la arma quien llama (encabezado grande); las demás llevan uno discreto. */
  nuevaPagina(): void {
    this.page = this.pdf.addPage(CARTA);
    this.paginas++;
    this.y = CARTA[1] - MARGEN;
    if (this.paginas > 1) {
      this.texto(this.encabezadoContinuo, MARGEN, this.y, { size: 8, c: GRIS });
      this.y -= 22;
    }
  }

  /** Asegura `alto` puntos libres antes del pie; si no, salta de página. */
  espacio(alto: number): void {
    if (this.y - alto < 84) this.nuevaPagina();
  }

  texto(s: string, x: number, y: number, o: Estilo = {}): void {
    this.page.drawText(textoPdf(s), { x, y, font: o.f ?? this.font, size: o.size ?? 10, color: o.c ?? NEGRO });
  }

  derecha(s: string, xr: number, y: number, o: Estilo = {}): void {
    const f = o.f ?? this.font;
    const size = o.size ?? 10;
    this.texto(s, xr - f.widthOfTextAtSize(textoPdf(s), size), y, o);
  }

  centro(s: string, xc: number, y: number, o: Estilo = {}): void {
    const f = o.f ?? this.font;
    const size = o.size ?? 10;
    this.texto(s, xc - f.widthOfTextAtSize(textoPdf(s), size) / 2, y, o);
  }

  /** Párrafo justificado a la izquierda que salta de página si hace falta. */
  parrafo(s: string, o: Estilo & { x?: number; ancho?: number; interlinea?: number; despues?: number } = {}): void {
    const f = o.f ?? this.font;
    const size = o.size ?? 9.5;
    const x = o.x ?? MARGEN;
    const ancho = o.ancho ?? this.ancho - (x - MARGEN);
    const alto = o.interlinea ?? size * 1.45;
    for (const r of partirRenglones(s, f, size, ancho)) {
      this.espacio(alto);
      this.texto(r, x, this.y, { ...o, f, size });
      this.y -= alto;
    }
    this.y -= o.despues ?? 6;
  }

  /** Párrafo con un arranque en negritas ("PRIMERA. Objeto.") seguido de texto normal. */
  clausula(titulo: string, cuerpo: string, size = 9.5): void {
    const alto = size * 1.45;
    const tituloTxt = textoPdf(titulo) + ' ';
    const anchoTitulo = this.bold.widthOfTextAtSize(tituloTxt, size) + 2;
    const palabras = textoPdf(cuerpo).split(' ').filter(Boolean);
    // Primer renglón: título + lo que quepa del cuerpo.
    let primero = '';
    while (palabras.length) {
      const prueba = primero ? `${primero} ${palabras[0]}` : palabras[0];
      if (anchoTitulo + this.font.widthOfTextAtSize(prueba, size) > this.ancho) break;
      primero = prueba;
      palabras.shift();
    }
    this.espacio(alto * 2);
    this.texto(tituloTxt, MARGEN, this.y, { f: this.bold, size });
    this.texto(primero, MARGEN + anchoTitulo, this.y, { size });
    this.y -= alto;
    if (palabras.length) this.parrafo(palabras.join(' '), { size, despues: 0 });
    this.y -= 6;
  }

  linea(y = this.y): void {
    this.page.drawLine({ start: { x: MARGEN, y }, end: { x: CARTA[0] - MARGEN, y }, thickness: 0.5, color: LINEA });
  }

  /** Título de sección en mayúsculas pequeñas con una línea arriba. */
  seccion(s: string): void {
    this.espacio(40);
    this.y -= 8;
    this.linea(this.y + 12);
    this.texto(s.toUpperCase(), MARGEN, this.y, { f: this.bold, size: 8, c: GRIS });
    this.y -= 16;
  }

  /** Renglones "etiqueta: valor" en dos columnas. */
  pares(filas: [string, string][], o: { col?: number; x?: number; ancho?: number } = {}): void {
    const x = o.x ?? MARGEN;
    const col = o.col ?? 130;
    const ancho = (o.ancho ?? this.ancho) - col;
    for (const [k, v] of filas) {
      const renglones = partirRenglones(v || '-', this.font, 10, ancho);
      this.espacio(16 * renglones.length);
      this.texto(k, x, this.y, { c: GRIS });
      renglones.forEach((r, i) => this.texto(r, x + col, this.y - i * 13, {}));
      this.y -= 4 + 13 * renglones.length;
    }
  }

  /** Pie con contacto y número de página en todas las páginas. */
  cerrar(): Promise<Uint8Array> {
    const total = this.pdf.getPageCount();
    this.pdf.getPages().forEach((p, i) => {
      p.drawLine({ start: { x: MARGEN, y: 56 }, end: { x: CARTA[0] - MARGEN, y: 56 }, thickness: 0.5, color: LINEA });
      p.drawText(textoPdf(this.pie), { x: MARGEN, y: 42, font: this.font, size: 7.5, color: GRIS });
      const pag = `Página ${i + 1} de ${total}`;
      p.drawText(textoPdf(pag), {
        x: CARTA[0] - MARGEN - this.font.widthOfTextAtSize(textoPdf(pag), 7.5),
        y: 42,
        font: this.font,
        size: 7.5,
        color: GRIS,
      });
    });
    return this.pdf.save();
  }
}

export function contactoMarca(m: Marca): string {
  return [m.nombre, m.emailContacto, m.whatsapp ? `WhatsApp +${m.whatsapp.replace(/\D/g, '')}` : null]
    .filter(Boolean)
    .join('   ·   ');
}

export async function incrustarLogo(pdf: PDFDocument, logo: { data: Uint8Array; tipo: string } | null): Promise<PDFImage | null> {
  try {
    if (logo?.tipo === 'image/png') return await pdf.embedPng(logo.data);
    if (logo?.tipo === 'image/jpeg') return await pdf.embedJpg(logo.data);
  } catch {
    // un logo dañado no impide el documento
  }
  return null;
}

/**
 * Banda de color de la marca arriba de la primera página, con logo, nombre y,
 * a la derecha, el título del documento y su folio.
 */
export function bandaEncabezado(
  page: PDFPage,
  o: { color: RGB; logo: PDFImage | null; marca: string; titulo: string; subtitulo: string; font: PDFFont; bold: PDFFont }
): number {
  const [W, H] = CARTA;
  page.drawRectangle({ x: 0, y: H - 96, width: W, height: 96, color: o.color });
  let xNombre = MARGEN;
  if (o.logo) {
    const s = o.logo.scaleToFit(56, 56);
    page.drawImage(o.logo, { x: MARGEN, y: H - 48 - s.height / 2, width: s.width, height: s.height });
    xNombre = MARGEN + s.width + 12;
  }
  const t = (s: string, x: number, y: number, f: PDFFont, size: number) =>
    page.drawText(textoPdf(s), { x, y, font: f, size, color: BLANCO });
  const der = (s: string, y: number, f: PDFFont, size: number) =>
    t(s, W - MARGEN - f.widthOfTextAtSize(textoPdf(s), size), y, f, size);
  t(o.marca, xNombre, H - 54, o.bold, 18);
  der(o.titulo, H - 44, o.bold, 14);
  der(o.subtitulo, H - 62, o.font, 9);
  return H - 130;
}

export function dibujarPoligono(
  page: PDFPage,
  ring: Coordenada[],
  caja: { x: number; y: number; w: number; h: number },
  color: RGB
): void {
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
