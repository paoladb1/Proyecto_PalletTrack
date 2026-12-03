-- Location rows are linked to a warehouse; the legacy zone column is no longer used.
ALTER TABLE public."Ubicacion"
    ADD COLUMN IF NOT EXISTS almacen_id uuid REFERENCES public."Almacen"(id) ON DELETE RESTRICT;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'Ubicacion' AND column_name = 'zona'
    ) THEN
        -- Migrate old zone values to warehouse names only when the old column exists.
        EXECUTE $sql$
            INSERT INTO public."Almacen" (company_id, nombre)
            SELECT DISTINCT location.company_id, btrim(location.zona)
            FROM public."Ubicacion" AS location
            WHERE location.company_id IS NOT NULL AND nullif(btrim(location.zona), '') IS NOT NULL
            ON CONFLICT DO NOTHING
        $sql$;

        EXECUTE $sql$
            UPDATE public."Ubicacion" AS location
            SET almacen_id = warehouse.id
            FROM public."Almacen" AS warehouse
            WHERE location.almacen_id IS NULL
              AND location.company_id = warehouse.company_id
              AND lower(btrim(location.zona)) = lower(btrim(warehouse.nombre))
        $sql$;
    END IF;
END;
$$;

ALTER TABLE public."Ubicacion" DROP COLUMN IF EXISTS zona;
NOTIFY pgrst, 'reload schema';
