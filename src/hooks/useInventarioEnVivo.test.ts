import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { canalInventario } from './useInventarioEnVivo';

describe('canal de tiempo real del inventario', () => {
  const sql = readFileSync(
    path.join(__dirname, '../../supabase/migrations/20261205000000_realtime_inventario.sql'),
    'utf8'
  );

  it('el navegador escucha el mismo canal y evento que emite el trigger', () => {
    expect(canalInventario('inmobiliaria-alpha')).toBe('terra:inventario:inmobiliaria-alpha');
    expect(sql).toContain("'terra:inventario:' || NEW.tenant_id");
    expect(sql).toMatch(/'terreno',\s*\n\s*'terra:inventario:'/);
  });

  it('el aviso es público y no incluye datos de usuarios', () => {
    expect(sql).toMatch(/NEW\.tenant_id,\s*\n\s*false\s*\n\s*\)/);
    expect(sql).not.toMatch(/actualizado_por'/);
  });
});
