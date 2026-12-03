-- Do not let legacy Usuario constraints block Supabase Auth registration.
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
        SELECT i.company_id INTO v_company_id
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

    INSERT INTO public.profiles (user_id, company_id)
    VALUES (NEW.id, v_company_id);

    -- Usuario is a legacy compatibility table. profiles is the authoritative
    -- account-to-company relation used by the current application.
    BEGIN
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
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'Could not sync legacy Usuario row for auth user %: %', NEW.id, SQLERRM;
    END;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM public, anon, authenticated;
