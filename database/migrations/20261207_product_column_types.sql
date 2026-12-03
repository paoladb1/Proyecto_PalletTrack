-- Normalize legacy text columns to the types used by the application.
CREATE OR REPLACE FUNCTION pg_temp.product_try_jsonb(value text)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN value::jsonb;
EXCEPTION WHEN others THEN
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.product_jsonb_text_array(value jsonb)
RETURNS text[]
LANGUAGE plpgsql
AS $$
DECLARE
    result text[];
BEGIN
    IF jsonb_typeof(value) <> 'array' THEN
        RETURN '{}'::text[];
    END IF;
    SELECT coalesce(array_agg(item), '{}'::text[]) INTO result
    FROM jsonb_array_elements_text(value) AS elements(item);
    RETURN result;
END;
$$;

DO $$
DECLARE
    warehouses_type text;
    stock_type text;
BEGIN
    SELECT data_type INTO warehouses_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Producto' AND column_name = 'almacenes';

    IF warehouses_type IN ('character varying', 'text', 'character') THEN
        ALTER TABLE public."Producto" ALTER COLUMN almacenes DROP DEFAULT;
        ALTER TABLE public."Producto" ALTER COLUMN almacenes TYPE text[] USING (
            CASE
                WHEN jsonb_typeof(pg_temp.product_try_jsonb(almacenes::text)) = 'array'
                    THEN pg_temp.product_jsonb_text_array(pg_temp.product_try_jsonb(almacenes::text))
                WHEN nullif(btrim(almacenes::text), '') IS NOT NULL
                     AND upper(btrim(almacenes::text)) <> 'NULL'
                    THEN ARRAY[btrim(almacenes::text)]
                WHEN existencias::text ~ '^\s*[0-9]+\s*$'
                    THEN ARRAY['Almacén pendiente']
                ELSE '{}'::text[]
            END
        );
    END IF;

    SELECT data_type INTO stock_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Producto' AND column_name = 'existencias';

    IF stock_type IN ('character varying', 'text', 'character') THEN
        ALTER TABLE public."Producto" ALTER COLUMN existencias DROP DEFAULT;
        ALTER TABLE public."Producto" ALTER COLUMN existencias TYPE jsonb USING (
            CASE
                WHEN jsonb_typeof(pg_temp.product_try_jsonb(existencias::text)) = 'object'
                    THEN pg_temp.product_try_jsonb(existencias::text)
                WHEN jsonb_typeof(pg_temp.product_try_jsonb(existencias::text)) = 'number'
                     AND cardinality(almacenes) = 1
                    THEN jsonb_build_object(almacenes[1], (pg_temp.product_try_jsonb(existencias::text) #>> '{}')::integer)
                WHEN existencias::text ~ '^\s*[0-9]+\s*$' AND cardinality(almacenes) = 1
                    THEN jsonb_build_object(almacenes[1], btrim(existencias::text)::integer)
                ELSE '{}'::jsonb
            END
        );
    END IF;
END;
$$;

ALTER TABLE public."Producto"
    ALTER COLUMN almacenes SET DEFAULT '{}'::text[],
    ALTER COLUMN almacenes SET NOT NULL,
    ALTER COLUMN existencias SET DEFAULT '{}'::jsonb,
    ALTER COLUMN existencias SET NOT NULL;
