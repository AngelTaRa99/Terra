import { describe, expect, it } from 'vitest';
import { limpiarDominio, MarcaBody, TenantIdSchema, tipoDeImagen } from './marcas';
import { esRutaDePlataforma } from './tenant/host';

const base = {
  nombre: 'Lomas Inmobiliaria',
  dominio: 'https://Ventas.Lomas.mx/',
  tema: { primary: '#0F766E', secondary: '#0369a1', accent: '#ca8a04', mapBackground: '#f8fafc' },
  emailContacto: 'Ventas@Lomas.mx',
  whatsapp: '+52 (81) 1234-5678',
  visitaTimeoutMin: '45',
};

describe('MarcaBody', () => {
  it('normaliza dominio, colores, correo y WhatsApp', () => {
    expect(MarcaBody.parse(base)).toEqual({
      nombre: 'Lomas Inmobiliaria',
      dominio: 'ventas.lomas.mx',
      tema: { primary: '#0f766e', secondary: '#0369a1', accent: '#ca8a04', mapBackground: '#f8fafc' },
      emailContacto: 'ventas@lomas.mx',
      whatsapp: '528112345678',
      visitaTimeoutMin: 45,
    });
  });
  it('dominio y WhatsApp vacíos quedan en null', () => {
    const r = MarcaBody.parse({ ...base, dominio: '', whatsapp: '' });
    expect([r.dominio, r.whatsapp]).toEqual([null, null]);
  });
  it('rechaza dominios, colores y WhatsApp inválidos', () => {
    expect(MarcaBody.safeParse({ ...base, dominio: 'localhost' }).success).toBe(false);
    expect(MarcaBody.safeParse({ ...base, dominio: 'a b.com' }).success).toBe(false);
    expect(MarcaBody.safeParse({ ...base, tema: { ...base.tema, primary: 'red' } }).success).toBe(false);
    expect(MarcaBody.safeParse({ ...base, whatsapp: '8112345' }).success).toBe(false);
    expect(MarcaBody.safeParse({ ...base, visitaTimeoutMin: -1 }).success).toBe(false);
  });
  it('limpiarDominio quita protocolo, ruta y puerto', () => {
    expect(limpiarDominio(' HTTP://A.b.com:443/x/y ')).toBe('a.b.com');
  });
  it('TenantIdSchema', () => {
    expect(TenantIdSchema.safeParse('lomas-2').success).toBe(true);
    expect(TenantIdSchema.safeParse('Lomas').success).toBe(false);
    expect(TenantIdSchema.safeParse('-x').success).toBe(false);
    expect(TenantIdSchema.safeParse('../etc').success).toBe(false);
  });
});

describe('tipoDeImagen', () => {
  it('reconoce PNG, JPEG y WebP por sus bytes, no SVG ni texto', () => {
    expect(tipoDeImagen(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image/png');
    expect(tipoDeImagen(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(tipoDeImagen(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(tipoDeImagen(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(tipoDeImagen(new Uint8Array())).toBeNull();
  });
});

describe('esRutaDePlataforma', () => {
  it('solo /superadmin, /api/superadmin y /api/logo', () => {
    expect(esRutaDePlataforma('/superadmin')).toBe(true);
    expect(esRutaDePlataforma('/superadmin/marcas/x')).toBe(true);
    expect(esRutaDePlataforma('/api/superadmin/login')).toBe(true);
    expect(esRutaDePlataforma('/api/logo/alpha')).toBe(true);
    expect(esRutaDePlataforma('/superadminx')).toBe(false);
    expect(esRutaDePlataforma('/admin')).toBe(false);
    expect(esRutaDePlataforma('/api/terrenos')).toBe(false);
  });
});
