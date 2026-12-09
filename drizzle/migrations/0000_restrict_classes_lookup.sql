DROP POLICY IF EXISTS "Students can find classes by invite code" ON public.classes;
CREATE OR REPLACE FUNCTION public.find_class_by_invite_code(_code text)
RETURNS TABLE(id uuid, title text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT c.id, c.title FROM public.classes c WHERE c.invite_code = _code LIMIT 1 $$;
REVOKE EXECUTE ON FUNCTION public.find_class_by_invite_code(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.find_class_by_invite_code(text) TO authenticated;