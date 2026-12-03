-- Keep confirmed dispatches immutable even when callers access Supabase directly.
DROP POLICY IF EXISTS company_dispatches_access ON public."Despacho";
DROP POLICY IF EXISTS company_dispatches_select ON public."Despacho";
DROP POLICY IF EXISTS company_dispatches_insert ON public."Despacho";
DROP POLICY IF EXISTS company_dispatches_update ON public."Despacho";
DROP POLICY IF EXISTS company_dispatches_delete ON public."Despacho";

CREATE POLICY company_dispatches_select
    ON public."Despacho" FOR SELECT TO authenticated
    USING (company_id = public.current_company_id());

CREATE POLICY company_dispatches_insert
    ON public."Despacho" FOR INSERT TO authenticated
    WITH CHECK (company_id = public.current_company_id() AND estado = 'Pendiente');

CREATE POLICY company_dispatches_update
    ON public."Despacho" FOR UPDATE TO authenticated
    USING (company_id = public.current_company_id() AND estado = 'Pendiente')
    WITH CHECK (company_id = public.current_company_id() AND estado = 'Pendiente');

CREATE POLICY company_dispatches_delete
    ON public."Despacho" FOR DELETE TO authenticated
    USING (company_id = public.current_company_id() AND estado = 'Pendiente');

-- Confirmation is the only allowed transition to Despachada. The function
-- performs inventory, dispatch, movement, and telemetry updates atomically.
CREATE OR REPLACE FUNCTION public.confirm_dispatch(p_codigo text, p_fecha timestamptz)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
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
            coalesce(existencias, '{}'::jsonb), ARRAY[v_dispatch.almacen],
            to_jsonb(coalesce((existencias ->> v_dispatch.almacen)::integer, 0) - 1), true
        )
        WHERE sku = v_dispatch.sku AND company_id = v_company_id AND activo
          AND almacenes @> ARRAY[v_dispatch.almacen]
          AND coalesce((existencias ->> v_dispatch.almacen)::integer, 0) > 0;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'No hay existencias disponibles para la tarima.';
        END IF;
    END IF;

    UPDATE public."Despacho"
    SET estado = 'Despachada'
    WHERE id = v_dispatch.id AND company_id = v_company_id;

    INSERT INTO public."Movimiento" (fecha, tarima, lote, evento, ubicacion, escaner, company_id)
    VALUES (p_fecha, v_dispatch.codigo, v_dispatch.lote, 'Despacho', v_dispatch.ubicacion, 'SCANNER-01', v_company_id);

    INSERT INTO public."Telemetria" (escaner, tarima, bateria, evento, descripcion, fecha, company_id)
    VALUES ('SCANNER-01', v_dispatch.codigo, 90, 'DESPACHO_CONFIRMADO',
            'Despacho confirmado para la orden ' || v_dispatch.orden || '.', p_fecha, v_company_id);
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_dispatch(text, timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_dispatch(text, timestamptz) TO authenticated;
