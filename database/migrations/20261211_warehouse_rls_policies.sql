-- Replace any stale or restrictive warehouse policies with company-scoped rules.
ALTER TABLE public."Almacen" ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    existing_policy record;
BEGIN
    FOR existing_policy IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'Almacen'
    LOOP
        EXECUTE format('DROP POLICY %I ON public."Almacen"', existing_policy.policyname);
    END LOOP;
END;
$$;

CREATE POLICY company_warehouses_select
    ON public."Almacen" FOR SELECT TO authenticated
    USING (company_id = public.current_company_id());

CREATE POLICY company_warehouses_insert
    ON public."Almacen" FOR INSERT TO authenticated
    WITH CHECK (company_id = public.current_company_id());

CREATE POLICY company_warehouses_update
    ON public."Almacen" FOR UPDATE TO authenticated
    USING (company_id = public.current_company_id())
    WITH CHECK (company_id = public.current_company_id());

CREATE POLICY company_warehouses_delete
    ON public."Almacen" FOR DELETE TO authenticated
    USING (company_id = public.current_company_id());

REVOKE ALL ON public."Almacen" FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."Almacen" TO authenticated;
NOTIFY pgrst, 'reload schema';
