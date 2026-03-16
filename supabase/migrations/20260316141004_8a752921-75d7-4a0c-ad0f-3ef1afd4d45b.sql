
-- Allow teachers to view student profiles (for results page)
CREATE POLICY "Teachers view student profiles"
ON public.profiles FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM class_students cs
    JOIN classes c ON c.id = cs.class_id
    WHERE cs.student_id = profiles.user_id
    AND c.teacher_id = auth.uid()
  )
);

-- Allow students to find classes by invite code (for joining)
CREATE POLICY "Students can find classes by invite code"
ON public.classes FOR SELECT
TO authenticated
USING (true);
