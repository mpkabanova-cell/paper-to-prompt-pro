
DROP POLICY IF EXISTS "Anyone inserts usage log" ON public.ai_usage_log;
CREATE POLICY "Authenticated inserts usage log" ON public.ai_usage_log FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
