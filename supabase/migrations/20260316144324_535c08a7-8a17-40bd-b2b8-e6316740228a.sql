
-- Create security definer function to check class membership
CREATE OR REPLACE FUNCTION public.is_class_member(_user_id uuid, _class_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.class_students
    WHERE student_id = _user_id AND class_id = _class_id
  )
$$;

-- Drop the problematic policy on classes that causes recursion
DROP POLICY IF EXISTS "Students view their classes" ON public.classes;

-- Recreate using security definer function
CREATE POLICY "Students view their classes"
ON public.classes FOR SELECT TO authenticated
USING (
  auth.uid() = teacher_id
  OR public.is_class_member(auth.uid(), id)
);
