import { degrees, PDFImage, rgb } from 'pdf-lib';
import { Coordenada } from '@/types';
import {
  bandaEncabezado,
  CARTA,
  contactoMarca,
  dibujarPoligono,
  dinero,
  fechaCorta,
  fechaLarga,
  folioTxt,
  GRIS,
  incrustarLogo,
  Lapiz,
  Marca,
  MARGEN,
  num,
  textoPdf,
} from '@/lib/pdf/base';
import { calendarioPagos, FORMA_PAGO_TXT, PlanVenta } from '@/lib/ventas';

/**
 * Contrato de compraventa genérico (modelo de demostración, no asesoría legal)
 * y comprobante de venta para el asesor. Ambos salen de la copia de datos que
 * guarda la venta, así que se pueden volver a imprimir igual cuando sea.
 */

export interface DatosVenta {
  folio: number;
  fecha: Date;
  estado: 'activa' | 'cancelada';
  marca: Marca;
  logo: { data: Uint8Array; tipo: string } | null;
  vendedor: { nombre: string; email: string };
  terreno: {
    proyecto: string;
    clave: string;
    areaM2: number;
    perimetroM: number;
    medidasLados: number[];
    ubicacion: Coordenada[];
    precioM2: number;
  };
  comprador: {
    nombre: string;
    telefono: string;
    email: string | null;
    domicilio: string;
    identificacion: string | null;
    ocupacion: string | null;
  };
  beneficiario: { nombre: string; parentesco: string | null; telefono: string | null } | null;
  formaPago: 'contado' | 'plazos';
  plan: PlanVenta;
  notas: string | null;
}

const MARCA_AGUA_DEMO = 'MODELO DE DEMOSTRACIÓN';

function marcaDeAgua(l: Lapiz, texto: string, color = rgb(0.75, 0.75, 0.78)) {
  const size = 46;
  const ancho = l.bold.widthOfTextAtSize(textoPdf(texto), size);
  for (const p of l.pdf.getPages()) {
    // Diagonal centrada en la hoja.
    const a = (35 * Math.PI) / 180;
    const x = CARTA[0] / 2 - (Math.cos(a) * ancho) / 2;
    const y = CARTA[1] / 2 - (Math.sin(a) * ancho) / 2;
    p.drawText(textoPdf(texto), { x, y, size, font: l.bold, color, opacity: 0.16, rotate: degrees(35) });
  }
}

function medidas(lados: number[]): string {
  return lados.map((m, i) => `lado ${i + 1}: ${num(m, 2)} m`).join('; ');
}

function firma(l: Lapiz, x: number, ancho: number, rol: string, nombre: string) {
  l.page.drawLine({ start: { x, y: l.y }, end: { x: x + ancho, y: l.y }, thickness: 0.7, color: rgb(0.3, 0.3, 0.32) });
  l.centro(rol, x + ancho / 2, l.y - 12, { f: l.bold, size: 8.5 });
  l.centro(nombre.length > 42 ? nombre.slice(0, 40) + '...' : nombre, x + ancho / 2, l.y - 24, { size: 8.5, c: GRIS });
}

async function iniciar(d: DatosVenta, titulo: string): Promise<{ l: Lapiz; logo: PDFImage | null }> {
  const l = await Lapiz.crear({
    titulo: `${titulo} ${d.terreno.clave} - ${d.marca.nombre}`,
    autor: d.marca.nombre,
    color: d.marca.colorPrimario,
    pie: contactoMarca(d.marca),
    encabezadoContinuo: `${d.marca.nombre} · ${titulo} · Folio ${folioTxt(d.folio)} · Terreno ${d.terreno.clave}`,
  });
  const logo = await incrustarLogo(l.pdf, d.logo);
  l.nuevaPagina();
  l.y = bandaEncabezado(l.page, {
    color: l.color,
    logo,
    marca: d.marca.nombre,
    titulo: titulo.toUpperCase(),
    subtitulo: `Folio ${folioTxt(d.folio)} · ${fechaLarga(d.fecha)}`,
    font: l.font,
    bold: l.bold,
  });
  return { l, logo };
}

function filasPago(d: DatosVenta): [string, string][] {
  const p = d.plan;
  const filas: [string, string][] = [
    ['Precio por m²', dinero(d.terreno.precioM2)],
    ['Precio total', dinero(p.total)],
    ['Forma de pago', FORMA_PAGO_TXT[d.formaPago]],
  ];
  if (d.formaPago === 'plazos' && p.meses && p.mensualidad && p.diaPago) {
    const pagos = calendarioPagos(p, d.fecha);
    filas.push(['Enganche', dinero(p.enganche)]);
    filas.push(['Saldo a plazos', dinero(p.saldo)]);
    filas.push([
      'Mensualidades',
      p.ultimaMensualidad !== p.mensualidad && p.meses > 1
        ? `${p.meses - 1} de ${dinero(p.mensualidad)} y una última de ${dinero(p.ultimaMensualidad!)}`
        : `${p.meses} de ${dinero(p.mensualidad)}`,
    ]);
    filas.push(['Día de pago', `${p.diaPago} de cada mes`]);
    if (pagos.length) filas.push(['Primer / último pago', `${fechaLarga(pagos[0].fecha)} / ${fechaLarga(pagos[pagos.length - 1].fecha)}`]);
  }
  return filas;
}

export async function generarContratoPdf(d: DatosVenta): Promise<Uint8Array> {
  const { l } = await iniciar(d, 'Contrato de compraventa');
  const c = d.comprador;
  const p = d.plan;
  const aPlazos = d.formaPago === 'plazos' && p.meses && p.mensualidad && p.diaPago;
  const vendedora = `"${d.marca.nombre}"`;

  l.parrafo(
    `CONTRATO DE COMPRAVENTA ${aPlazos ? 'A PLAZOS ' : ''}DE INMUEBLE que celebran, por una parte, ${d.marca.nombre}, a quien en lo sucesivo se le denominará "LA VENDEDORA", representada en este acto por su asesor(a) ${d.vendedor.nombre}; y por la otra, ${c.nombre}, a quien en lo sucesivo se le denominará "EL COMPRADOR", al tenor de las siguientes declaraciones y cláusulas.`,
    { f: l.bold, size: 9.5, despues: 10 }
  );

  l.seccion('Declaraciones');
  l.clausula(
    'I. Declara LA VENDEDORA:',
    `que es la desarrolladora y comercializadora del fraccionamiento "${d.terreno.proyecto}"; que el terreno objeto de este contrato está libre de gravámenes y al corriente en sus contribuciones; y que su asesor(a) cuenta con las facultades necesarias para celebrar este contrato.`
  );
  l.clausula(
    'II. Declara EL COMPRADOR:',
    `llamarse ${c.nombre}${c.ocupacion ? `, de ocupación ${c.ocupacion}` : ''}, con domicilio en ${c.domicilio}${
      c.identificacion ? `, identificándose con ${c.identificacion}` : ''
    }, teléfono ${c.telefono}${c.email ? ` y correo ${c.email}` : ''}; que tiene la capacidad legal para obligarse y que conoce físicamente el terreno y su ubicación.`
  );

  l.seccion('Cláusulas');
  l.clausula(
    'PRIMERA. Objeto.',
    `LA VENDEDORA vende a EL COMPRADOR, y éste compra, el terreno identificado con la clave ${d.terreno.clave} del fraccionamiento "${d.terreno.proyecto}", con una superficie de ${num(d.terreno.areaM2)} m² y un perímetro de ${num(d.terreno.perimetroM)} m, con las siguientes medidas: ${medidas(d.terreno.medidasLados)}. El croquis del terreno se agrega como Anexo A.`
  );
  l.clausula(
    'SEGUNDA. Precio.',
    `Las partes fijan como precio total de la operación la cantidad de ${dinero(p.total)}, que resulta de ${num(d.terreno.areaM2)} m² a razón de ${dinero(d.terreno.precioM2)} por metro cuadrado.`
  );
  if (aPlazos) {
    const pagos = calendarioPagos(p, d.fecha);
    const ultima = p.ultimaMensualidad !== p.mensualidad ? `, salvo la última, que será de ${dinero(p.ultimaMensualidad!)}` : '';
    l.clausula(
      'TERCERA. Forma de pago.',
      `EL COMPRADOR pagará el precio de la siguiente forma: (a) un enganche de ${dinero(p.enganche)} a la firma de este contrato; y (b) el saldo de ${dinero(p.saldo)} en ${p.meses} mensualidades consecutivas de ${dinero(p.mensualidad!)}${ultima}, pagaderas el día ${p.diaPago} de cada mes, a partir del ${fechaLarga(pagos[0].fecha)} y hasta el ${fechaLarga(pagos[pagos.length - 1].fecha)}. El calendario de pagos se agrega como Anexo B. Las mensualidades no generan intereses mientras se paguen en tiempo.`
    );
    l.clausula(
      'CUARTA. Pagos atrasados.',
      'Si EL COMPRADOR se atrasa en el pago de alguna mensualidad, LA VENDEDORA podrá cobrar la penalización que tenga publicada al momento del atraso. El atraso de tres mensualidades consecutivas dará derecho a LA VENDEDORA a rescindir este contrato en los términos de la cláusula SÉPTIMA.'
    );
  } else {
    l.clausula(
      'TERCERA. Forma de pago.',
      `EL COMPRADOR paga el precio total de ${dinero(p.total)} de contado a la firma de este contrato. Este documento sirve como el recibo más amplio que en derecho proceda, una vez que LA VENDEDORA confirme la recepción del pago.`
    );
    l.clausula('CUARTA. Pagos atrasados.', 'Al tratarse de una compraventa de contado, no aplican mensualidades ni penalizaciones por atraso.');
  }
  l.clausula(
    'QUINTA. Posesión y escrituración.',
    `LA VENDEDORA entrega la posesión física del terreno a EL COMPRADOR ${aPlazos ? 'una vez cubierto el enganche' : 'a la firma de este contrato'}. La escritura pública se otorgará ante el notario que designe LA VENDEDORA cuando EL COMPRADOR haya liquidado el precio total; los gastos, impuestos y honorarios de la escrituración correrán a cargo de EL COMPRADOR, salvo los que la ley imponga a LA VENDEDORA.`
  );
  const b = d.beneficiario;
  l.clausula(
    'SEXTA. Beneficiario.',
    b
      ? `EL COMPRADOR designa como beneficiario(a) a ${b.nombre}${b.parentesco ? ` (${b.parentesco})` : ''}${
          b.telefono ? `, con teléfono ${b.telefono}` : ''
        }, quien en caso de fallecimiento de EL COMPRADOR podrá subrogarse en los derechos y obligaciones de este contrato, previa acreditación ante LA VENDEDORA.`
      : 'EL COMPRADOR no designa beneficiario en este acto. Podrá hacerlo después por escrito ante LA VENDEDORA.'
  );
  l.clausula(
    'SÉPTIMA. Rescisión.',
    `Este contrato podrá rescindirse por incumplimiento de cualquiera de las partes. Si la rescisión es imputable a EL COMPRADOR, LA VENDEDORA le devolverá las cantidades pagadas, descontando una pena convencional equivalente al 10% del precio total, y el terreno volverá a estar disponible para su venta.`
  );
  l.clausula(
    'OCTAVA. Domicilios y jurisdicción.',
    `Para todo lo relacionado con este contrato, las partes señalan como domicilio de EL COMPRADOR el indicado en sus declaraciones y el de LA VENDEDORA el de sus oficinas, y se someten a las leyes y tribunales competentes del lugar donde se ubica el inmueble, renunciando a cualquier otro fuero.`
  );
  if (d.notas) l.clausula('NOVENA. Acuerdos adicionales.', d.notas);

  l.parrafo(
    `Leído que fue el presente contrato y enteradas las partes de su contenido y alcance, lo firman de conformidad el ${fechaLarga(d.fecha)}.`,
    { despues: 4 }
  );

  // Firmas: siempre juntas en la misma página.
  const filasFirma = b ? 3 : 2;
  l.espacio(70 * filasFirma + 10);
  l.y -= 44;
  const col = (l.ancho - 40) / 2;
  firma(l, MARGEN, col, 'LA VENDEDORA', `${d.marca.nombre}, por ${d.vendedor.nombre}`);
  firma(l, MARGEN + col + 40, col, 'EL COMPRADOR', c.nombre);
  l.y -= 70;
  firma(l, MARGEN, col, 'TESTIGO', 'Nombre y firma');
  firma(l, MARGEN + col + 40, col, 'TESTIGO', 'Nombre y firma');
  if (b) {
    l.y -= 70;
    firma(l, MARGEN + (l.ancho - col) / 2, col, 'BENEFICIARIO(A)', b.nombre);
  }
  l.y -= 40;

  // Anexo A: croquis y datos del terreno.
  l.nuevaPagina();
  l.texto('ANEXO A. Croquis del terreno', MARGEN, l.y, { f: l.bold, size: 12, c: l.color });
  l.y -= 20;
  l.pares([
    ['Fraccionamiento', d.terreno.proyecto],
    ['Clave', d.terreno.clave],
    ['Superficie', `${num(d.terreno.areaM2)} m²`],
    ['Perímetro', `${num(d.terreno.perimetroM)} m`],
    ['Medidas', medidas(d.terreno.medidasLados)],
    ['Coordenadas', d.terreno.ubicacion.map((p) => `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`).slice(0, 6).join(' · ')],
  ]);
  const altoCroquis = 260;
  l.espacio(altoCroquis + 10);
  dibujarPoligono(l.page, d.terreno.ubicacion, { x: MARGEN, y: l.y - altoCroquis, w: l.ancho, h: altoCroquis }, l.color);
  l.y -= altoCroquis + 16;
  l.parrafo('Croquis ilustrativo, sin escala, generado a partir del polígono del plano del fraccionamiento.', { size: 8, c: GRIS });

  // Anexo B: calendario de pagos.
  if (aPlazos) {
    const pagos = calendarioPagos(p, d.fecha);
    l.nuevaPagina();
    l.texto('ANEXO B. Calendario de pagos', MARGEN, l.y, { f: l.bold, size: 12, c: l.color });
    l.y -= 18;
    l.texto(`Enganche de ${dinero(p.enganche)} pagado a la firma, el ${fechaLarga(d.fecha)}.`, MARGEN, l.y, { size: 9 });
    l.y -= 20;
    const cols = [MARGEN, MARGEN + 60, MARGEN + 200, MARGEN + 340];
    const cabecera = () => {
      l.texto('No.', cols[0], l.y, { f: l.bold, size: 8.5, c: GRIS });
      l.texto('Fecha límite', cols[1], l.y, { f: l.bold, size: 8.5, c: GRIS });
      l.derecha('Monto', cols[3] - 20, l.y, { f: l.bold, size: 8.5, c: GRIS });
      l.derecha('Saldo después del pago', CARTA[0] - MARGEN, l.y, { f: l.bold, size: 8.5, c: GRIS });
      l.y -= 6;
      l.linea();
      l.y -= 12;
    };
    cabecera();
    for (const pg of pagos) {
      if (l.y < 92) {
        l.nuevaPagina();
        cabecera();
      }
      l.texto(String(pg.numero), cols[0], l.y, { size: 9 });
      l.texto(fechaCorta(pg.fecha), cols[1], l.y, { size: 9 });
      l.derecha(dinero(pg.monto), cols[3] - 20, l.y, { size: 9 });
      l.derecha(dinero(pg.saldoDespues), CARTA[0] - MARGEN, l.y, { size: 9 });
      l.y -= 14;
    }
    l.y -= 6;
    l.linea(l.y + 8);
    l.texto('Total a plazos', cols[1], l.y - 6, { f: l.bold, size: 9 });
    l.derecha(dinero(p.saldo), cols[3] - 20, l.y - 6, { f: l.bold, size: 9 });
  }

  marcaDeAgua(l, d.estado === 'cancelada' ? 'VENTA CANCELADA' : MARCA_AGUA_DEMO, d.estado === 'cancelada' ? rgb(0.85, 0.2, 0.2) : undefined);
  // Aviso legal en la primera hoja, arriba del pie.
  const primera = l.pdf.getPage(0);
  primera.drawText(
    textoPdf('Modelo genérico de demostración generado por Terra. No constituye asesoría legal: revísalo con un abogado o notario antes de usarlo.'),
    { x: MARGEN, y: 64, size: 7, font: l.font, color: GRIS }
  );
  return l.cerrar();
}

export async function generarComprobantePdf(d: DatosVenta): Promise<Uint8Array> {
  const { l } = await iniciar(d, 'Comprobante de venta');
  const c = d.comprador;
  const mitad = l.ancho / 2;

  // Asesor y comprador lado a lado.
  const y0 = l.y;
  l.texto('ASESOR', MARGEN, l.y, { f: l.bold, size: 8, c: GRIS });
  l.texto('COMPRADOR', MARGEN + mitad, l.y, { f: l.bold, size: 8, c: GRIS });
  l.y -= 15;
  l.texto(d.vendedor.nombre, MARGEN, l.y, { f: l.bold, size: 12 });
  l.texto(c.nombre.length > 40 ? c.nombre.slice(0, 38) + '...' : c.nombre, MARGEN + mitad, l.y, { f: l.bold, size: 12 });
  l.y -= 14;
  l.texto(d.vendedor.email, MARGEN, l.y, { size: 9, c: GRIS });
  l.texto(`Tel. ${c.telefono}${c.email ? ` · ${c.email}` : ''}`, MARGEN + mitad, l.y, { size: 9, c: GRIS });
  l.y -= 13;
  const dom = c.domicilio.length > 60 ? c.domicilio.slice(0, 58) + '...' : c.domicilio;
  l.texto(dom, MARGEN + mitad, l.y, { size: 9, c: GRIS });
  l.y = Math.min(l.y, y0 - 46) - 10;

  l.seccion('Terreno');
  const yTerreno = l.y;
  l.texto(d.terreno.clave, MARGEN, l.y - 6, { f: l.bold, size: 22, c: l.color });
  l.y -= 22;
  l.texto(d.terreno.proyecto, MARGEN, l.y, { size: 11, c: GRIS });
  l.y -= 20;
  l.pares(
    [
      ['Superficie', `${num(d.terreno.areaM2)} m²`],
      ['Perímetro', `${num(d.terreno.perimetroM)} m`],
      ['Medidas', d.terreno.medidasLados.map((m) => `${num(m, 1)} m`).join(' × ')],
    ],
    { col: 90, ancho: l.ancho - 180 }
  );
  dibujarPoligono(l.page, d.terreno.ubicacion, { x: MARGEN + l.ancho - 160, y: yTerreno - 120, w: 160, h: 112 }, l.color);
  l.y = Math.min(l.y, yTerreno - 124);

  l.seccion('Pago');
  // Dos columnas para que el comprobante quepa en una hoja.
  const filas = filasPago(d);
  const izq = filas.slice(0, Math.ceil(filas.length / 2));
  const der = filas.slice(izq.length);
  const yPago = l.y;
  l.pares(izq, { col: 90, ancho: mitad - 12 });
  const yIzq = l.y;
  l.y = yPago;
  l.pares(der, { x: MARGEN + mitad, col: 90, ancho: mitad });
  l.y = Math.min(l.y, yIzq);

  if (d.beneficiario) {
    l.seccion('Beneficiario');
    const b = d.beneficiario;
    l.parrafo([b.nombre, b.parentesco, b.telefono ? `Tel. ${b.telefono}` : null].filter(Boolean).join('   ·   '), { size: 10 });
  }
  if (d.notas) {
    l.seccion('Notas');
    l.parrafo(d.notas);
  }

  // Recibo del primer pago.
  l.espacio(130);
  l.y -= 6;
  const recibido = d.formaPago === 'contado' ? d.plan.total : d.plan.enganche;
  l.page.drawRectangle({ x: MARGEN, y: l.y - 34, width: l.ancho, height: 46, color: rgb(0.96, 0.96, 0.97) });
  l.texto(
    `${d.formaPago === 'contado' ? 'Pago de contado' : 'Enganche'} recibido: ${dinero(recibido)}`,
    MARGEN + 12,
    l.y - 4,
    { f: l.bold, size: 11 }
  );
  l.texto(`Venta registrada el ${fechaLarga(d.fecha)} con el folio ${folioTxt(d.folio)}.`, MARGEN + 12, l.y - 20, { size: 8.5, c: GRIS });
  l.y -= 84;
  const col = (l.ancho - 40) / 2;
  firma(l, MARGEN, col, 'ASESOR', d.vendedor.nombre);
  firma(l, MARGEN + col + 40, col, 'COMPRADOR', c.nombre);

  if (d.estado === 'cancelada') marcaDeAgua(l, 'VENTA CANCELADA', rgb(0.85, 0.2, 0.2));
  l.pdf.getPage(0).drawText(textoPdf('Comprobante para el control de ventas del asesor. No sustituye al contrato.'), {
    x: MARGEN,
    y: 64,
    size: 7,
    font: l.font,
    color: GRIS,
  });
  return l.cerrar();
}
