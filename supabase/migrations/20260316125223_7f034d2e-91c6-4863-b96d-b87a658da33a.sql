
CREATE TYPE public.app_role AS ENUM ('teacher', 'student');
CREATE TYPE public.task_type AS ENUM ('fill_gaps', 'multiple_choice', 'drag_drop', 'matching', 'word_order', 'listening');
CREATE TYPE public.assignment_status AS ENUM ('draft', 'published', 'archived');
CREATE TYPE public.attempt_status AS ENUM ('in_progress', 'submitted', 'graded');

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$ LANGUAGE plpgsql SET search_path = public;

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role app_role NOT NULL, UNIQUE (user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
CREATE POLICY "Users can read own roles" ON public.user_roles FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own roles" ON public.user_roles FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '', organization_name TEXT, avatar_url TEXT,
  interface_language TEXT DEFAULT 'ru',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "view own profile" ON public.profiles FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "insert own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS TRIGGER AS $$
BEGIN INSERT INTO public.profiles (user_id, full_name) VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', '')); RETURN NEW; END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TABLE public.classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL, invite_code TEXT NOT NULL DEFAULT substr(md5(random()::text), 1, 8),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Teachers manage classes" ON public.classes FOR ALL USING (auth.uid() = teacher_id);
CREATE TRIGGER update_classes_updated_at BEFORE UPDATE ON public.classes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.class_students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID REFERENCES public.classes(id) ON DELETE CASCADE NOT NULL,
  student_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (class_id, student_id)
);
ALTER TABLE public.class_students ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Teachers manage class students" ON public.class_students FOR ALL
  USING (EXISTS (SELECT 1 FROM public.classes c WHERE c.id = class_students.class_id AND c.teacher_id = auth.uid()));
CREATE POLICY "Students view memberships" ON public.class_students FOR SELECT USING (auth.uid() = student_id);
CREATE POLICY "Students join classes" ON public.class_students FOR INSERT WITH CHECK (auth.uid() = student_id);

CREATE POLICY "Students view their classes" ON public.classes FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.class_students cs WHERE cs.class_id = classes.id AND cs.student_id = auth.uid()));

CREATE TABLE public.assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL, description TEXT, instruction TEXT, text_body TEXT,
  task_type task_type NOT NULL DEFAULT 'fill_gaps',
  difficulty_level INT DEFAULT 1 CHECK (difficulty_level BETWEEN 1 AND 5),
  grade_range TEXT, grammar_topic TEXT, word_bank_json JSONB,
  settings_json JSONB DEFAULT '{}'::jsonb,
  status assignment_status NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Teachers manage assignments" ON public.assignments FOR ALL USING (auth.uid() = teacher_id);
CREATE TRIGGER update_assignments_updated_at BEFORE UPDATE ON public.assignments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.task_publications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID REFERENCES public.assignments(id) ON DELETE CASCADE NOT NULL,
  teacher_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  class_id UUID REFERENCES public.classes(id) ON DELETE CASCADE NOT NULL,
  available_from TIMESTAMPTZ DEFAULT now(), deadline_at TIMESTAMPTZ,
  attempts_limit INT DEFAULT 1, show_answers_mode TEXT DEFAULT 'after_submit',
  published_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.task_publications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Teachers manage publications" ON public.task_publications FOR ALL USING (auth.uid() = teacher_id);
CREATE POLICY "Students view publications" ON public.task_publications FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.class_students cs WHERE cs.class_id = task_publications.class_id AND cs.student_id = auth.uid()));

CREATE POLICY "Students view assignments" ON public.assignments FOR SELECT
  USING (assignments.status = 'published' AND EXISTS (
    SELECT 1 FROM public.task_publications tp
    JOIN public.class_students cs ON cs.class_id = tp.class_id
    WHERE tp.assignment_id = assignments.id AND cs.student_id = auth.uid()
  ));

CREATE TABLE public.gaps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID REFERENCES public.assignments(id) ON DELETE CASCADE NOT NULL,
  gap_order INT NOT NULL DEFAULT 0, placeholder_text TEXT,
  correct_answer TEXT NOT NULL, accepted_answers JSONB DEFAULT '[]'::jsonb,
  check_mode TEXT DEFAULT 'case_insensitive', score_weight INT DEFAULT 1,
  hint_text TEXT, explanation_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.gaps ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Teachers manage gaps" ON public.gaps FOR ALL
  USING (EXISTS (SELECT 1 FROM public.assignments a WHERE a.id = gaps.assignment_id AND a.teacher_id = auth.uid()));
CREATE POLICY "Students view gaps" ON public.gaps FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.assignments a
    JOIN public.task_publications tp ON tp.assignment_id = a.id
    JOIN public.class_students cs ON cs.class_id = tp.class_id
    WHERE a.id = gaps.assignment_id AND cs.student_id = auth.uid() AND a.status = 'published'
  ));

CREATE TABLE public.student_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id UUID REFERENCES public.task_publications(id) ON DELETE CASCADE NOT NULL,
  student_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  attempt_number INT NOT NULL DEFAULT 1,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(), submitted_at TIMESTAMPTZ,
  score INT DEFAULT 0, max_score INT DEFAULT 0,
  status attempt_status NOT NULL DEFAULT 'in_progress'
);
ALTER TABLE public.student_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students manage attempts" ON public.student_attempts FOR ALL USING (auth.uid() = student_id);
CREATE POLICY "Teachers view attempts" ON public.student_attempts FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.task_publications tp WHERE tp.id = student_attempts.publication_id AND tp.teacher_id = auth.uid()));

CREATE TABLE public.student_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID REFERENCES public.student_attempts(id) ON DELETE CASCADE NOT NULL,
  gap_id UUID REFERENCES public.gaps(id) ON DELETE CASCADE NOT NULL,
  student_answer TEXT, is_correct BOOLEAN,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.student_answers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students manage answers" ON public.student_answers FOR ALL
  USING (EXISTS (SELECT 1 FROM public.student_attempts sa WHERE sa.id = student_answers.attempt_id AND sa.student_id = auth.uid()));
CREATE POLICY "Teachers view answers" ON public.student_answers FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.student_attempts sa
    JOIN public.task_publications tp ON tp.id = sa.publication_id
    WHERE sa.id = student_answers.attempt_id AND tp.teacher_id = auth.uid()
  ));

CREATE TABLE public.source_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  file_type TEXT NOT NULL, file_url TEXT NOT NULL, original_name TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.source_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Teachers manage files" ON public.source_files FOR ALL USING (auth.uid() = teacher_id);

CREATE TABLE public.audio_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  file_url TEXT NOT NULL, duration_sec INT, original_name TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.audio_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Teachers manage audio" ON public.audio_files FOR ALL USING (auth.uid() = teacher_id);

INSERT INTO storage.buckets (id, name, public) VALUES ('source-files', 'source-files', false);
INSERT INTO storage.buckets (id, name, public) VALUES ('audio-files', 'audio-files', true);

CREATE POLICY "upload source files" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'source-files' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "view own source files" ON storage.objects FOR SELECT
  USING (bucket_id = 'source-files' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "view audio files" ON storage.objects FOR SELECT USING (bucket_id = 'audio-files');
CREATE POLICY "upload audio files" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'audio-files' AND auth.uid()::text = (storage.foldername(name))[1]);
