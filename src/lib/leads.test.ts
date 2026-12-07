import { describe, expect, it } from 'vitest';
import { huellaIp, ipDe, LeadBody, primerError, textoWhatsapp, waMeUrl } from './leads';

const UUID = '3f2b8c1e-8a4d-4b7e-9f10-2c3d4e5f6a7b';

describe('LeadBody', () => {
  it('acepta correo o teléfono y normaliza vacíos a null', () => {
    const r = LeadBody.parse({ nombre: '  Ana   López ', email: ' ANA@Correo.com ', telefono: '' });
    expect(r).toMatchObject({ nombre: 'Ana López', email: 'ana@correo.com', telefono: null, mensaje: null });
    const t = LeadBody.parse({ nombre: 'Ana', telefono: '+52 (81) 1234-5678', proyecto_id: UUID });
    expect(t.email).toBeNull();
    expect(t.proyecto_id).toBe(UUID);
  });

  it('exige al menos un medio de contacto', () => {
    const r = LeadBody.safeParse({ nombre: 'Ana', email: '', telefono: '   ' });
    expect(r.success).toBe(false);
    if (!r.success) expect(primerError(r.error)).toMatch(/correo o un teléfono/);
  });

  it('rechaza correo o teléfono mal formados, nombres cortos y proyectos que no son uuid', () => {
    expect(LeadBody.safeParse({ nombre: 'Ana', email: 'no-es-correo' }).success).toBe(false);
    expect(LeadBody.safeParse({ nombre: 'Ana', telefono: '12-34' }).success).toBe(false);
    expect(LeadBody.safeParse({ nombre: 'Ana', telefono: 'llámame' }).success).toBe(false);
    expect(LeadBody.safeParse({ nombre: 'A', email: 'a@b.co' }).success).toBe(false);
    expect(LeadBody.safeParse({ nombre: 'Ana', email: 'a@b.co', proyecto_id: '1; DROP' }).success).toBe(false);
    expect(LeadBody.safeParse({ nombre: 'Ana', email: 'a@b.co', mensaje: 'x'.repeat(2001) }).success).toBe(false);
    expect(LeadBody.safeParse(null).success).toBe(false);
  });

  it('el nombre no admite saltos de línea (evita inyectar cabeceras en el asunto del correo)', () => {
    const r = LeadBody.parse({ nombre: 'Ana\r\nBcc: x@y.z', email: 'a@b.co' });
    expect(r.nombre).toBe('Ana Bcc: x@y.z');
  });
});

describe('waMeUrl', () => {
  it('deja solo dígitos y codifica el texto', () => {
    expect(waMeUrl('+52 (81) 1234-5678', 'Hola, ¿sigue libre?')).toBe(
      'https://wa.me/528112345678?text=Hola%2C%20%C2%BFsigue%20libre%3F'
    );
  });
  it('sin número válido devuelve null', () => {
    expect(waMeUrl(null, 'x')).toBeNull();
    expect(waMeUrl('', 'x')).toBeNull();
    expect(waMeUrl('123', 'x')).toBeNull();
  });
  it('arma el texto con el terreno', () => {
    expect(textoWhatsapp({ nombre: 'Ana', terreno: 'ALT-001', proyecto: 'Altavista' })).toBe(
      'Hola, soy Ana. Me interesa el terreno ALT-001 de Altavista. Acabo de dejar mis datos en su página.'
    );
    expect(textoWhatsapp({ nombre: 'Ana' })).toBe('Hola, soy Ana. Acabo de dejar mis datos en su página.');
  });
});

describe('IP', () => {
  it('toma la primera IP de x-forwarded-for', () => {
    expect(ipDe(new Headers({ 'x-forwarded-for': '1.2.3.4, 10.0.0.1' }))).toBe('1.2.3.4');
    expect(ipDe(new Headers({ 'x-real-ip': '5.6.7.8' }))).toBe('5.6.7.8');
    expect(ipDe(new Headers())).toBe('unknown');
  });
  it('la huella depende de la sal y no contiene la IP', () => {
    const a = huellaIp('1.2.3.4', 's1');
    expect(a).toHaveLength(64);
    expect(a).not.toContain('1.2.3.4');
    expect(huellaIp('1.2.3.4', 's2')).not.toBe(a);
    expect(huellaIp('1.2.3.4', 's1')).toBe(a);
  });
});
