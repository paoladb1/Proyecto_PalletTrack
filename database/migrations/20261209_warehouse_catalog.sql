-- Add a company-owned warehouse catalog and link each storage location to it.
CREATE TABLE IF NOT EXISTS public."Almacen" (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre text NOT NULL CHECK (btrim(nombre) <> ''),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public."Almacen"
    ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS almacen_company_nombre_unique
    ON public."Almacen" (company_id, lower(btrim(nombre)));

ALTER TABLE public."Ubicacion"
    ADD COLUMN IF NOT EXISTS almacen_id uuid REFERENCES public."Almacen"(id) ON DELETE RESTRICT;

-- Preserve current zones as warehouse names for rows already assigned to a company.
INSERT INTO public."Almacen" (company_id, nombre)
SELECT DISTINCT company_id, btrim(zona)
FROM public."Ubicacion"
WHERE company_id IS NOT NULL AND nullif(btrim(zona), '') IS NOT NULL
ON CONFLICT DO NOTHING;

-- Keep existing product stock warehouse names in the shared catalog as well.
INSERT INTO public."Almacen" (company_id, nombre)
SELECT DISTINCT product.company_id, btrim(warehouses.name)
FROM public."Producto" AS product
CROSS JOIN LATERAL unnest(product.almacenes) AS warehouses(name)
WHERE product.company_id IS NOT NULL AND nullif(btrim(warehouses.name), '') IS NOT NULL
ON CONFLICT DO NOTHING;

UPDATE public."Ubicacion" AS location
SET almacen_id = warehouse.id
FROM public."Almacen" AS warehouse
WHERE location.almacen_id IS NULL
  AND location.company_id = warehouse.company_id
  AND lower(btrim(location.zona)) = lower(btrim(warehouse.nombre));

ALTER TABLE public."Almacen" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS company_warehouses_select ON public."Almacen";
CREATE POLICY company_warehouses_select
    ON public."Almacen" FOR SELECT TO authenticated
    USING (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_warehouses_insert ON public."Almacen";
CREATE POLICY company_warehouses_insert
    ON public."Almacen" FOR INSERT TO authenticated
    WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_warehouses_update ON public."Almacen";
CREATE POLICY company_warehouses_update
    ON public."Almacen" FOR UPDATE TO authenticated
    USING (company_id = public.current_company_id())
    WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_warehouses_delete ON public."Almacen";
CREATE POLICY company_warehouses_delete
    ON public."Almacen" FOR DELETE TO authenticated
    USING (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_warehouses_guard ON public."Almacen";
CREATE POLICY company_warehouses_guard
    ON public."Almacen" AS RESTRICTIVE FOR ALL TO public
    USING (auth.uid() IS NOT NULL AND company_id = public.current_company_id())
    WITH CHECK (auth.uid() IS NOT NULL AND company_id = public.current_company_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON public."Almacen" TO authenticated;
