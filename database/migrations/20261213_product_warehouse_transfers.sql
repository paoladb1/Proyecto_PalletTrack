CREATE TABLE IF NOT EXISTS public.product_transfers (
    id uuid PRIMARY KEY,
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
    sku text NOT NULL,
    producto text NOT NULL,
    unidad text NOT NULL,
    almacen_origen text NOT NULL,
    almacen_destino text NOT NULL,
    cantidad integer NOT NULL CHECK (cantidad > 0),
    existencias_origen integer NOT NULL CHECK (existencias_origen >= 0),
    existencias_destino integer NOT NULL CHECK (existencias_destino >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT product_transfers_different_warehouses CHECK (almacen_origen <> almacen_destino)
);

CREATE INDEX IF NOT EXISTS product_transfers_company_created_idx
    ON public.product_transfers (company_id, created_at DESC);

ALTER TABLE public.product_transfers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS product_transfers_select_company ON public.product_transfers;
CREATE POLICY product_transfers_select_company ON public.product_transfers
    FOR SELECT TO authenticated USING (company_id = public.current_company_id());

REVOKE ALL ON public.product_transfers FROM anon, authenticated;
GRANT SELECT ON public.product_transfers TO authenticated;

CREATE OR REPLACE FUNCTION public.transfer_product_between_warehouses(
    p_transfer_id uuid,
    p_sku text,
    p_almacen_origen text,
    p_almacen_destino text,
    p_cantidad integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_company_id uuid;
    v_user_id uuid;
    v_product public."Producto"%ROWTYPE;
    v_transfer public.product_transfers%ROWTYPE;
    v_origin text;
    v_destination text;
    v_origin_stock_key text;
    v_destination_stock_key text;
    v_origin_stock integer;
    v_destination_stock integer;
    v_stocks jsonb;
    v_warehouses text[];
BEGIN
    v_user_id := auth.uid();
    v_company_id := public.current_company_id();
    IF v_user_id IS NULL OR v_company_id IS NULL THEN
        RAISE EXCEPTION 'La sesión no tiene una empresa asignada.';
    END IF;
    IF p_transfer_id IS NULL OR nullif(btrim(p_sku), '') IS NULL
       OR nullif(btrim(p_almacen_origen), '') IS NULL
       OR nullif(btrim(p_almacen_destino), '') IS NULL
       OR p_cantidad IS NULL OR p_cantidad <= 0 THEN
        RAISE EXCEPTION 'Completa producto, almacenes y una cantidad mayor a cero.';
    END IF;

    SELECT * INTO v_transfer
    FROM public.product_transfers
    WHERE id = p_transfer_id AND company_id = v_company_id;
    IF FOUND THEN
        IF v_transfer.sku <> btrim(p_sku)
           OR lower(v_transfer.almacen_origen) <> lower(btrim(p_almacen_origen))
           OR lower(v_transfer.almacen_destino) <> lower(btrim(p_almacen_destino))
           OR v_transfer.cantidad <> p_cantidad THEN
            RAISE EXCEPTION 'El identificador del traspaso ya fue utilizado para otra operación.';
        END IF;
        SELECT * INTO v_product
        FROM public."Producto"
        WHERE sku = v_transfer.sku AND company_id = v_company_id;
        IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró el producto del traspaso.'; END IF;
        RETURN jsonb_build_object(
            'transfer', to_jsonb(v_transfer),
            'product', jsonb_build_object(
                'sku', v_product.sku, 'producto', v_product.nombre,
                'unidad', v_product.unidad_medida, 'almacenes', v_product.almacenes,
                'existencias', v_product.existencias, 'activo', v_product.activo
            )
        );
    END IF;

    SELECT * INTO v_product
    FROM public."Producto"
    WHERE sku = btrim(p_sku) AND company_id = v_company_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró el producto solicitado.'; END IF;
    IF NOT coalesce(v_product.activo, false) THEN RAISE EXCEPTION 'No se puede mover un producto inactivo.'; END IF;

    SELECT nombre INTO v_origin FROM public."Almacen"
    WHERE company_id = v_company_id AND lower(btrim(nombre)) = lower(btrim(p_almacen_origen));
    SELECT nombre INTO v_destination FROM public."Almacen"
    WHERE company_id = v_company_id AND lower(btrim(nombre)) = lower(btrim(p_almacen_destino));
    IF v_origin IS NULL OR v_destination IS NULL THEN
        RAISE EXCEPTION 'El almacén de origen o destino ya no está registrado.';
    END IF;
    IF lower(v_origin) = lower(v_destination) THEN RAISE EXCEPTION 'El origen y el destino deben ser diferentes.'; END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM unnest(coalesce(v_product.almacenes, ARRAY[]::text[])) AS stored_warehouse(name)
        WHERE lower(btrim(stored_warehouse.name)) = lower(v_origin)
    ) THEN
        RAISE EXCEPTION 'El producto no está asociado al almacén de origen.';
    END IF;

    SELECT stock.key INTO v_origin_stock_key
    FROM jsonb_each(coalesce(v_product.existencias, '{}'::jsonb)) AS stock(key, value)
    WHERE lower(btrim(stock.key)) = lower(v_origin)
    LIMIT 1;
    SELECT stock.key INTO v_destination_stock_key
    FROM jsonb_each(coalesce(v_product.existencias, '{}'::jsonb)) AS stock(key, value)
    WHERE lower(btrim(stock.key)) = lower(v_destination)
    LIMIT 1;

    v_origin_stock := coalesce((v_product.existencias ->> coalesce(v_origin_stock_key, v_origin))::integer, 0);
    v_destination_stock := coalesce((v_product.existencias ->> coalesce(v_destination_stock_key, v_destination))::integer, 0);
    IF v_origin_stock < p_cantidad THEN RAISE EXCEPTION 'No hay suficientes existencias en el almacén de origen.'; END IF;
    SELECT coalesce(jsonb_object_agg(stock.key, stock.value), '{}'::jsonb) INTO v_stocks
    FROM jsonb_each(coalesce(v_product.existencias, '{}'::jsonb)) AS stock(key, value)
    WHERE lower(btrim(stock.key)) NOT IN (lower(v_origin), lower(v_destination));
    v_stocks := jsonb_set(v_stocks, ARRAY[v_origin], to_jsonb(v_origin_stock - p_cantidad), true);
    v_stocks := jsonb_set(v_stocks, ARRAY[v_destination], to_jsonb(v_destination_stock + p_cantidad), true);

    SELECT coalesce(array_agg(stored_warehouse.name ORDER BY stored_warehouse.ordinal), ARRAY[]::text[])
    INTO v_warehouses
    FROM unnest(coalesce(v_product.almacenes, ARRAY[]::text[])) WITH ORDINALITY AS stored_warehouse(name, ordinal)
    WHERE lower(btrim(stored_warehouse.name)) NOT IN (lower(v_origin), lower(v_destination));
    v_warehouses := array_append(v_warehouses, v_origin);
    v_warehouses := array_append(v_warehouses, v_destination);

    UPDATE public."Producto"
    SET existencias = v_stocks, almacenes = v_warehouses
    WHERE sku = v_product.sku AND company_id = v_company_id;

    INSERT INTO public.product_transfers (
        id, company_id, user_id, sku, producto, unidad,
        almacen_origen, almacen_destino, cantidad,
        existencias_origen, existencias_destino
    ) VALUES (
        p_transfer_id, v_company_id, v_user_id, v_product.sku, v_product.nombre,
        v_product.unidad_medida, v_origin, v_destination, p_cantidad,
        v_origin_stock - p_cantidad, v_destination_stock + p_cantidad
    ) RETURNING * INTO v_transfer;

    RETURN jsonb_build_object(
        'transfer', to_jsonb(v_transfer),
        'product', jsonb_build_object(
            'sku', v_product.sku, 'producto', v_product.nombre,
            'unidad', v_product.unidad_medida, 'almacenes', v_warehouses,
            'existencias', v_stocks, 'activo', v_product.activo
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_product_between_warehouses(uuid, text, text, text, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.transfer_product_between_warehouses(uuid, text, text, text, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
