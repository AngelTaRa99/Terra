-- Terra · avisos en tiempo real del inventario (Supabase Realtime, Broadcast)
-- Cada cambio de estado de un terreno (incluidas las visitas que vencen) envía
-- un mensaje al canal público "terra:inventario:<tenant_id>". El mensaje solo
-- dice qué terreno cambió; el navegador vuelve a pedir el inventario por la API,
-- que ya filtra por tenant. El inventario de cada marca es público, así que el
-- aviso no expone nada que la API no muestre ya.
--
-- realtime.send solo existe en Supabase: en un Postgres sin Realtime (local, CI)
-- esta migración no hace nada y la app sigue con el refresco cada 15 s.

DO $mig$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'realtime' AND p.proname = 'send'
  ) THEN
    RAISE NOTICE 'realtime.send no existe: se omite el aviso en tiempo real';
    RETURN;
  END IF;

  CREATE OR REPLACE FUNCTION public.terra_avisar_cambio_terreno()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
  AS $fn$
  BEGIN
    BEGIN
      PERFORM realtime.send(
        jsonb_build_object(
          'proyecto_id', NEW.proyecto_id,
          'clave', NEW.clave,
          'estado', NEW.estado
        ),
        'terreno',
        'terra:inventario:' || NEW.tenant_id,
        false
      );
    EXCEPTION WHEN OTHERS THEN
      -- Un fallo de Realtime nunca debe deshacer el cambio de estado.
      RAISE WARNING 'terra: no se pudo enviar el aviso en tiempo real: %', SQLERRM;
    END;
    RETURN NULL;
  END
  $fn$;

  REVOKE EXECUTE ON FUNCTION public.terra_avisar_cambio_terreno() FROM PUBLIC;

  DROP TRIGGER IF EXISTS terra_terreno_cambio ON public.terrenos;
  CREATE TRIGGER terra_terreno_cambio
    AFTER UPDATE OF estado, visita_expira_at ON public.terrenos
    FOR EACH ROW
    WHEN (OLD.estado IS DISTINCT FROM NEW.estado
          OR OLD.visita_expira_at IS DISTINCT FROM NEW.visita_expira_at)
    EXECUTE FUNCTION public.terra_avisar_cambio_terreno();
END
$mig$;
