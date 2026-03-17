
-- Teacher-student direct link table
CREATE TABLE IF NOT EXISTS public.teacher_students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL,
  student_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(teacher_id, student_id)
);
ALTER TABLE public.teacher_students ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Teachers manage own students" ON public.teacher_students FOR ALL USING (auth.uid() = teacher_id);
CREATE POLICY "Students view own teachers" ON public.teacher_students FOR SELECT USING (auth.uid() = student_id);
CREATE POLICY "Students join teacher" ON public.teacher_students FOR INSERT WITH CHECK (auth.uid() = student_id);

-- Allow task assignment to individual students
ALTER TABLE public.task_publications ALTER COLUMN class_id DROP NOT NULL;
ALTER TABLE public.task_publications ADD COLUMN IF NOT EXISTS student_id uuid;
CREATE POLICY "Students view direct assignments" ON public.task_publications FOR SELECT USING (auth.uid() = student_id);

-- Teacher invite code on profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS teacher_invite_code text UNIQUE;

-- AI usage log for admin dashboard
CREATE TABLE IF NOT EXISTS public.ai_usage_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  action text NOT NULL,
  model text,
  tokens_input int DEFAULT 0,
  tokens_output int DEFAULT 0,
  cost_usd numeric(10,6) DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb DEFAULT '{}'::jsonb
);
ALTER TABLE public.ai_usage_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read usage log" ON public.ai_usage_log FOR SELECT USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Anyone inserts usage log" ON public.ai_usage_log FOR INSERT WITH CHECK (true);
