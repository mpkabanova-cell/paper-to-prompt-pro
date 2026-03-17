
-- Teacher assignment folders
CREATE TABLE public.assignment_folders (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  teacher_id UUID NOT NULL,
  title TEXT NOT NULL,
  parent_id UUID REFERENCES public.assignment_folders(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.assignment_folders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Teachers manage own folders"
  ON public.assignment_folders FOR ALL
  USING (auth.uid() = teacher_id);

-- Add folder_id to assignments
ALTER TABLE public.assignments ADD COLUMN folder_id UUID REFERENCES public.assignment_folders(id) ON DELETE SET NULL;

-- Create index
CREATE INDEX idx_assignments_folder_id ON public.assignments(folder_id);
