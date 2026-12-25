-- ==============================================================================
-- MIGRATION 12: ALINHA visitas_terreno COM A API FASTAPI
-- A API grava unidade_territorial_id e não envia uuid. Sem isto, toda a
-- sincronização de campo falha com HTTP 500 no esquema 01–11.
-- Idempotente: pode ser aplicada a uma base já em uso.
-- ==============================================================================

BEGIN;

ALTER TABLE visitas_terreno
    ADD COLUMN IF NOT EXISTS unidade_territorial_id UUID
        REFERENCES unidades_territoriais(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_visitas_unidade_territorial
    ON visitas_terreno (unidade_territorial_id)
    WHERE unidade_territorial_id IS NOT NULL;

-- O motivo da invalidação inclui o responsável e passa de 200 caracteres.
ALTER TABLE visitas_terreno
    ALTER COLUMN motivo_revisao TYPE VARCHAR(500);

-- uuid é o identificador do aparelho; quando não vem, é o próprio id.
CREATE OR REPLACE FUNCTION trg_visita_uuid_do_id()
RETURNS TRIGGER AS $$
BEGIN
    NEW.uuid := COALESCE(NEW.uuid, NEW.id);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_preencher_uuid_visita ON visitas_terreno;
CREATE TRIGGER trg_preencher_uuid_visita
BEFORE INSERT ON visitas_terreno
FOR EACH ROW
EXECUTE FUNCTION trg_visita_uuid_do_id();

COMMIT;
