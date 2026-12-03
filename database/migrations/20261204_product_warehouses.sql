ALTER TABLE public."Producto"
    ADD COLUMN IF NOT EXISTS almacenes text[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS existencias jsonb NOT NULL DEFAULT '{}';

DO $migration$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'Producto' AND column_name = 'norte'
    ) THEN
        EXECUTE $sql$
            UPDATE public."Producto"
            SET almacenes = CASE
                    WHEN cardinality(almacenes) > 0 THEN almacenes
                    ELSE array_remove(ARRAY[
                        CASE WHEN norte > 0 THEN 'norte' END,
                        CASE WHEN centro > 0 THEN 'centro' END,
                        CASE WHEN sur > 0 THEN 'sur' END
                    ], NULL)
                END,
                existencias = jsonb_build_object('norte', norte, 'centro', centro, 'sur', sur)
        $sql$;
    END IF;
END;
$migration$;

ALTER TABLE public."Producto"
    DROP COLUMN IF EXISTS norte,
    DROP COLUMN IF EXISTS centro,
    DROP COLUMN IF EXISTS sur;

DO $$
DECLARE
    constraint_name text;
BEGIN
    FOR constraint_name IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public."Despacho"'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%almacen%'
    LOOP
        EXECUTE format('ALTER TABLE public."Despacho" DROP CONSTRAINT %I', constraint_name);
    END LOOP;
END;
$$;

ALTER TABLE public."Despacho"
    DROP CONSTRAINT IF EXISTS despacho_almacen_not_blank;

ALTER TABLE public."Despacho"
    ADD CONSTRAINT despacho_almacen_not_blank
    CHECK (almacen IS NULL OR btrim(almacen) <> '');

CREATE OR REPLACE FUNCTION public.confirm_dispatch(p_codigo text, p_fecha timestamptz)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_company_id uuid;
    v_dispatch public."Despacho"%ROWTYPE;
BEGIN
    v_company_id := public.current_company_id();
    IF v_company_id IS NULL THEN
        RAISE EXCEPTION 'La sesión no tiene una empresa asignada.';
    END IF;

    SELECT * INTO v_dispatch
    FROM public."Despacho"
    WHERE codigo = p_codigo AND company_id = v_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No se encontró el despacho solicitado.';
    END IF;
    IF v_dispatch.estado <> 'Pendiente' THEN
        RAISE EXCEPTION 'El despacho ya fue procesado.';
    END IF;

    IF v_dispatch.sku IS NOT NULL AND v_dispatch.almacen IS NOT NULL THEN
        UPDATE public."Producto"
        SET existencias = jsonb_set(
            coalesce(existencias, '{}'::jsonb),
            ARRAY[v_dispatch.almacen],
            to_jsonb(coalesce((existencias ->> v_dispatch.almacen)::integer, 0) - 1),
            true
        )
        WHERE sku = v_dispatch.sku
          AND company_id = v_company_id
          AND activo
          AND almacenes @> ARRAY[v_dispatch.almacen]
          AND coalesce((existencias ->> v_dispatch.almacen)::integer, 0) > 0;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'No hay existencias disponibles para la tarima.';
        END IF;
    END IF;

    UPDATE public."Despacho" SET estado = 'Despachada' WHERE id = v_dispatch.id;

    INSERT INTO public."Movimiento" (fecha, tarima, lote, evento, ubicacion, escaner, company_id)
    VALUES (p_fecha, v_dispatch.codigo, v_dispatch.lote, 'Despacho', v_dispatch.ubicacion, 'SCANNER-01', v_company_id);

    INSERT INTO public."Telemetria" (escaner, tarima, bateria, evento, descripcion, fecha, company_id)
    VALUES ('SCANNER-01', v_dispatch.codigo, 90, 'DESPACHO_CONFIRMADO',
            'Despacho confirmado para la orden ' || v_dispatch.orden || '.', p_fecha, v_company_id);
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_dispatch(text, timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_dispatch(text, timestamptz) TO authenticated;
