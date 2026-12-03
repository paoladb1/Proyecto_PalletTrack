CREATE TABLE IF NOT EXISTS public.companies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.companies
    ADD COLUMN IF NOT EXISTS rfc text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS correo text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS telefono text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS direccion text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public."Usuario" (
    usuario_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    empresa_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    nombre varchar NOT NULL DEFAULT '',
    correo varchar NOT NULL DEFAULT '',
    contraseña varchar
);

ALTER TABLE public."Usuario"
    ADD COLUMN IF NOT EXISTS usuario_id uuid,
    ADD COLUMN IF NOT EXISTS empresa_id uuid,
    ADD COLUMN IF NOT EXISTS nombre varchar NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS correo varchar NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS contraseña varchar;

ALTER TABLE public."Usuario" ALTER COLUMN contraseña DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.profiles (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.company_invites (
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    invite_code text PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public."Ubicacion" (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    codigo_posicion text NOT NULL,
    zona text NOT NULL,
    rack text NOT NULL,
    nivel text NOT NULL DEFAULT '',
    estado text NOT NULL CHECK (estado IN ('Disponible', 'Ocupado')),
    company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public."Despacho" (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fecha timestamptz NOT NULL DEFAULT now(),
    codigo text,
    orden text NOT NULL DEFAULT '',
    lote text NOT NULL DEFAULT '',
    sku text,
    almacen text CHECK (almacen IN ('norte', 'centro', 'sur')),
    producto text NOT NULL DEFAULT '',
    ubicacion text NOT NULL DEFAULT '',
    estado text NOT NULL DEFAULT 'Pendiente' CHECK (estado IN ('Pendiente', 'Despachada')),
    company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE
);

ALTER TABLE public."Ubicacion"
    ADD COLUMN IF NOT EXISTS nivel text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS estado text NOT NULL DEFAULT 'Disponible',
    ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE;

ALTER TABLE public."Ubicacion"
    ALTER COLUMN id SET DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS ubicacion_company_codigo_unique
    ON public."Ubicacion" (company_id, codigo_posicion);

ALTER TABLE public."Despacho"
    ADD COLUMN IF NOT EXISTS fecha timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN IF NOT EXISTS codigo text,
    ADD COLUMN IF NOT EXISTS orden text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS lote text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS sku text,
    ADD COLUMN IF NOT EXISTS almacen text,
    ADD COLUMN IF NOT EXISTS producto text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS ubicacion text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS estado text NOT NULL DEFAULT 'Pendiente',
    ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE;

ALTER TABLE public."Despacho"
    ALTER COLUMN id SET DEFAULT gen_random_uuid(),
    ALTER COLUMN fecha SET DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS despacho_company_codigo_unique
    ON public."Despacho" (company_id, codigo);

CREATE TABLE IF NOT EXISTS public."Movimiento" (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fecha timestamptz NOT NULL,
    tarima text NOT NULL,
    lote text NOT NULL,
    evento text NOT NULL,
    ubicacion text NOT NULL,
    escaner text NOT NULL,
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public."Telemetria" (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    escaner text NOT NULL,
    tarima text NOT NULL,
    bateria integer NOT NULL CHECK (bateria BETWEEN 0 AND 100),
    evento text NOT NULL,
    descripcion text NOT NULL,
    fecha timestamptz NOT NULL,
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE
);

ALTER TABLE public."Producto"
    ADD COLUMN IF NOT EXISTS norte integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS centro integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS sur integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS activo boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id);

ALTER TABLE public."Producto"
    ALTER COLUMN id SET DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS producto_company_sku_unique
    ON public."Producto" (company_id, sku);

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Usuario" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Producto" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Ubicacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Despacho" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Movimiento" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Telemetria" ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.current_company_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.company_id
    FROM public.profiles AS p
    WHERE p.user_id = auth.uid()
    LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_company_id uuid;
    v_company_name text;
    v_join_code text;
    v_new_company_code text;
BEGIN
    v_join_code := nullif(btrim(NEW.raw_user_meta_data ->> 'company_join_code'), '');

    IF v_join_code IS NOT NULL THEN
        SELECT i.company_id
        INTO v_company_id
        FROM public.company_invites AS i
        WHERE i.invite_code = v_join_code;

        IF v_company_id IS NULL THEN
            RAISE EXCEPTION 'El código de invitación de empresa no es válido.';
        END IF;
    ELSE
        v_company_name := nullif(btrim(NEW.raw_user_meta_data ->> 'company_name'), '');
        v_new_company_code := nullif(btrim(NEW.raw_user_meta_data ->> 'new_company_invite_code'), '');

        IF v_company_name IS NULL OR v_new_company_code IS NULL THEN
            RAISE EXCEPTION 'Se requiere el nombre de empresa y un código de invitación inicial.';
        END IF;

        INSERT INTO public.companies (name)
        VALUES (v_company_name)
        RETURNING id INTO v_company_id;

        INSERT INTO public.company_invites (company_id, invite_code)
        VALUES (v_company_id, v_new_company_code);
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public."Producto"
        WHERE sku = 'PRO-001'
    ) THEN
        INSERT INTO public."Producto" (sku, nombre, unidad_medida, norte, centro, sur, activo, company_id)
        VALUES ('PRO-001', 'Tarima de madera', 'Pieza', 120, 0, 0, true, v_company_id);
    END IF;

    INSERT INTO public.profiles (user_id, company_id)
    VALUES (NEW.id, v_company_id);

    INSERT INTO public."Usuario" (usuario_id, empresa_id, nombre, correo)
    VALUES (
        NEW.id,
        v_company_id,
        coalesce(NEW.raw_user_meta_data ->> 'name', ''),
        coalesce(NEW.email, '')
    )
    ON CONFLICT (usuario_id) DO UPDATE
    SET empresa_id = EXCLUDED.empresa_id,
        nombre = EXCLUDED.nombre,
        correo = EXCLUDED.correo;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_pallettrack ON auth.users;
CREATE TRIGGER on_auth_user_created_pallettrack
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

DO $$
DECLARE
    v_user auth.users%ROWTYPE;
    v_company_id uuid;
    v_company_name text;
    v_join_code text;
    v_new_company_code text;
BEGIN
    FOR v_user IN
        SELECT u.*
        FROM auth.users AS u
        LEFT JOIN public.profiles AS p ON p.user_id = u.id
        WHERE p.user_id IS NULL
    LOOP
        v_company_id := NULL;
        v_company_name := nullif(btrim(v_user.raw_user_meta_data ->> 'company_name'), '');
        v_join_code := nullif(btrim(v_user.raw_user_meta_data ->> 'company_join_code'), '');
        v_new_company_code := nullif(btrim(v_user.raw_user_meta_data ->> 'new_company_invite_code'), '');

        IF v_join_code IS NOT NULL THEN
            SELECT i.company_id
            INTO v_company_id
            FROM public.company_invites AS i
            WHERE i.invite_code = v_join_code;

            IF v_company_id IS NULL THEN
                RAISE NOTICE 'Skipping existing auth user %: invitation code is not available.', v_user.id;
                CONTINUE;
            END IF;
        ELSIF v_company_name IS NOT NULL AND v_new_company_code IS NOT NULL THEN
            SELECT i.company_id
            INTO v_company_id
            FROM public.company_invites AS i
            WHERE i.invite_code = v_new_company_code;

            IF v_company_id IS NULL THEN
                INSERT INTO public.companies (name)
                VALUES (v_company_name)
                RETURNING id INTO v_company_id;

                INSERT INTO public.company_invites (company_id, invite_code)
                VALUES (v_company_id, v_new_company_code);
            END IF;
        ELSE
            RAISE NOTICE 'Skipping existing auth user %: company metadata is incomplete.', v_user.id;
            CONTINUE;
        END IF;

        INSERT INTO public.profiles (user_id, company_id)
        VALUES (v_user.id, v_company_id)
        ON CONFLICT (user_id) DO NOTHING;
    END LOOP;
END;
$$;

INSERT INTO public."Usuario" (usuario_id, empresa_id, nombre, correo)
SELECT u.id,
       p.company_id,
       coalesce(u.raw_user_meta_data ->> 'name', ''),
       coalesce(u.email, '')
FROM auth.users AS u
JOIN public.profiles AS p ON p.user_id = u.id
ON CONFLICT (usuario_id) DO UPDATE
SET empresa_id = EXCLUDED.empresa_id,
    nombre = EXCLUDED.nombre,
    correo = EXCLUDED.correo;

DROP POLICY IF EXISTS profiles_select_self ON public.profiles;
CREATE POLICY profiles_select_self
    ON public.profiles FOR SELECT TO authenticated
    USING (user_id = auth.uid());

DROP POLICY IF EXISTS companies_select_members ON public.companies;
CREATE POLICY companies_select_members
    ON public.companies FOR SELECT TO authenticated
    USING (id = public.current_company_id());

DROP POLICY IF EXISTS companies_update_members ON public.companies;
CREATE POLICY companies_update_members
    ON public.companies FOR UPDATE TO authenticated
    USING (id = public.current_company_id())
    WITH CHECK (id = public.current_company_id());

DROP POLICY IF EXISTS company_products_access ON public."Producto";
CREATE POLICY company_products_access
    ON public."Producto" AS RESTRICTIVE FOR ALL TO public
    USING (auth.uid() IS NOT NULL AND company_id = public.current_company_id())
    WITH CHECK (auth.uid() IS NOT NULL AND company_id = public.current_company_id());

DROP POLICY IF EXISTS company_products_select ON public."Producto";
CREATE POLICY company_products_select
    ON public."Producto" FOR SELECT TO authenticated
    USING (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_products_insert ON public."Producto";
CREATE POLICY company_products_insert
    ON public."Producto" FOR INSERT TO authenticated
    WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_products_update ON public."Producto";
CREATE POLICY company_products_update
    ON public."Producto" FOR UPDATE TO authenticated
    USING (company_id = public.current_company_id())
    WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_products_delete ON public."Producto";
CREATE POLICY company_products_delete
    ON public."Producto" FOR DELETE TO authenticated
    USING (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_locations_access ON public."Ubicacion";
CREATE POLICY company_locations_access
    ON public."Ubicacion" FOR ALL TO authenticated
    USING (company_id = public.current_company_id())
    WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_locations_guard ON public."Ubicacion";
CREATE POLICY company_locations_guard
    ON public."Ubicacion" AS RESTRICTIVE FOR ALL TO public
    USING (auth.uid() IS NOT NULL AND company_id = public.current_company_id())
    WITH CHECK (auth.uid() IS NOT NULL AND company_id = public.current_company_id());

DROP POLICY IF EXISTS company_dispatches_access ON public."Despacho";
CREATE POLICY company_dispatches_access
    ON public."Despacho" FOR ALL TO authenticated
    USING (company_id = public.current_company_id())
    WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_dispatches_guard ON public."Despacho";
CREATE POLICY company_dispatches_guard
    ON public."Despacho" AS RESTRICTIVE FOR ALL TO public
    USING (auth.uid() IS NOT NULL AND company_id = public.current_company_id())
    WITH CHECK (auth.uid() IS NOT NULL AND company_id = public.current_company_id());

DROP POLICY IF EXISTS company_dispatches_delete ON public."Despacho";
CREATE POLICY company_dispatches_delete
    ON public."Despacho" FOR DELETE TO authenticated
    USING (company_id = public.current_company_id() AND estado = 'Pendiente');
DROP POLICY IF EXISTS company_movements_select ON public."Movimiento";
CREATE POLICY company_movements_select
    ON public."Movimiento" FOR SELECT TO authenticated
    USING (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_movements_insert ON public."Movimiento";
CREATE POLICY company_movements_insert
    ON public."Movimiento" FOR INSERT TO authenticated
    WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_movements_update ON public."Movimiento";
CREATE POLICY company_movements_update
    ON public."Movimiento" FOR UPDATE TO authenticated
    USING (company_id = public.current_company_id())
    WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_movements_delete ON public."Movimiento";
CREATE POLICY company_movements_delete
    ON public."Movimiento" FOR DELETE TO authenticated
    USING (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_telemetry_select ON public."Telemetria";
CREATE POLICY company_telemetry_select
    ON public."Telemetria" FOR SELECT TO authenticated
    USING (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_telemetry_insert ON public."Telemetria";
CREATE POLICY company_telemetry_insert
    ON public."Telemetria" FOR INSERT TO authenticated
    WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_telemetry_update ON public."Telemetria";
CREATE POLICY company_telemetry_update
    ON public."Telemetria" FOR UPDATE TO authenticated
    USING (company_id = public.current_company_id())
    WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS company_telemetry_delete ON public."Telemetria";
CREATE POLICY company_telemetry_delete
    ON public."Telemetria" FOR DELETE TO authenticated
    USING (company_id = public.current_company_id());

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

    SELECT *
    INTO v_dispatch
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
        SET norte = norte - CASE WHEN v_dispatch.almacen = 'norte' THEN 1 ELSE 0 END,
            centro = centro - CASE WHEN v_dispatch.almacen = 'centro' THEN 1 ELSE 0 END,
            sur = sur - CASE WHEN v_dispatch.almacen = 'sur' THEN 1 ELSE 0 END
        WHERE sku = v_dispatch.sku
          AND company_id = v_company_id
          AND activo
          AND CASE v_dispatch.almacen
                WHEN 'norte' THEN norte
                WHEN 'centro' THEN centro
                WHEN 'sur' THEN sur
                ELSE 0
              END > 0;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'No hay existencias disponibles para la tarima.';
        END IF;
    END IF;

    UPDATE public."Despacho"
    SET estado = 'Despachada'
    WHERE id = v_dispatch.id;

    INSERT INTO public."Movimiento" (fecha, tarima, lote, evento, ubicacion, escaner, company_id)
    VALUES (p_fecha, v_dispatch.codigo, v_dispatch.lote, 'Despacho', v_dispatch.ubicacion, 'SCANNER-01', v_company_id);

    INSERT INTO public."Telemetria" (escaner, tarima, bateria, evento, descripcion, fecha, company_id)
    VALUES ('SCANNER-01', v_dispatch.codigo, 90, 'DESPACHO_CONFIRMADO',
            'Despacho confirmado para la orden ' || v_dispatch.orden || '.', p_fecha, v_company_id);
END;
$$;

REVOKE ALL ON public.companies, public.profiles, public.company_invites, public."Usuario" FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.companies TO authenticated;
GRANT SELECT ON public.profiles TO authenticated;
REVOKE ALL ON public.company_invites FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."Producto" TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."Ubicacion" TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."Despacho" TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."Movimiento", public."Telemetria" TO authenticated;
REVOKE ALL ON FUNCTION public.current_company_id() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_company_id() TO anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.confirm_dispatch(text, timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_dispatch(text, timestamptz) TO authenticated;

DO $$
DECLARE
    product_id_sequence text;
BEGIN
    product_id_sequence := pg_get_serial_sequence('public."Producto"', 'id');
    IF product_id_sequence IS NOT NULL THEN
        EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO authenticated', product_id_sequence);
    END IF;
END;
$$;
