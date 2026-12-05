-- Solo para pruebas (CI y local): imita realtime.send de Supabase guardando los
-- mensajes en una tabla, para comprobar que el trigger del inventario se dispara.
CREATE SCHEMA IF NOT EXISTS realtime;
CREATE TABLE IF NOT EXISTS realtime.test_messages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payload JSONB NOT NULL,
  event TEXT NOT NULL,
  topic TEXT NOT NULL,
  private BOOLEAN NOT NULL
);
CREATE OR REPLACE FUNCTION realtime.send(payload jsonb, event text, topic text, private boolean DEFAULT true)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO realtime.test_messages (payload, event, topic, private) VALUES (payload, event, topic, private);
$$;
