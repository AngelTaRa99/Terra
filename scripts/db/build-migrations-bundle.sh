#!/usr/bin/env bash
# Genera supabase/migrations-bundle.sql: todas las migraciones en un solo script
# para pegar en el SQL Editor de Supabase. Registra cada una en
# supabase_migrations.schema_migrations y omite las ya registradas.
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT=supabase/migrations-bundle.sql
{
cat <<'HDR'
-- Terra · script único de migraciones para el SQL Editor de Supabase.
-- Generado por scripts/db/build-migrations-bundle.sh; no editar a mano.
-- Seguro de repetir: cada migración se omite si ya está en
-- supabase_migrations.schema_migrations (mismo formato que usa `supabase db push`).

CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version text NOT NULL PRIMARY KEY,
  statements text[],
  name text
);
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS statements text[];
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS name text;
HDR
n=0
for f in $(ls supabase/migrations/*.sql | sort); do
  n=$((n+1)); b=$(basename "$f" .sql); v=${b%%_*}; name=${b#*_}; tag="terra_m$n"
  if grep -q "\$$tag\$" "$f"; then echo "tag collision in $f" >&2; exit 1; fi
  printf '\n-- ============ %s ============\n' "$b"
  printf 'DO $run$\nDECLARE v_sql text := $%s$\n' "$tag"
  cat "$f"; printf '\n$%s$;\nBEGIN\n' "$tag"
  printf "  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '%s') THEN\n" "$v"
  printf "    RAISE NOTICE 'Migración %s ya aplicada, se omite';\n    RETURN;\n  END IF;\n" "$b"
  printf "  EXECUTE v_sql;\n  INSERT INTO supabase_migrations.schema_migrations (version, name, statements)\n  VALUES ('%s', '%s', ARRAY[v_sql]);\nEND\n\$run\$;\n" "$v" "$name"
done
} > "$OUT"
echo "OK: $OUT"
