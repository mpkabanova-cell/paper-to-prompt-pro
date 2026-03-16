import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, CheckCircle2, XCircle, Send } from 'lucide-react';

interface GapInfo {
  id: string;
  gap_order: number;
  correct_answer: string;
  accepted_answers: string[] | null;
  hint_text: string | null;
  check_mode: string | null;
}

export default function StudentTask() {
  const { publicationId } = useParams();
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [assignment, setAssignment] = useState<any>(null);
  const [gaps, setGaps] = useState<GapInfo[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, boolean> | null>(null);
  const [score, setScore] = useState<{ score: number; max: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [attemptId, setAttemptId] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !publicationId) return;
    const load = async () => {
      // Get publication
      const { data: pub } = await supabase
        .from('task_publications')
        .select('*, assignments(*)')
        .eq('id', publicationId)
        .maybeSingle();

      if (!pub) { setLoading(false); return; }

      const a = pub.assignments as any;
      setAssignment(a);

      // Get gaps
      const { data: gapsData } = await supabase
        .from('gaps')
        .select('*')
        .eq('assignment_id', a.id)
        .order('gap_order');

      if (gapsData) setGaps(gapsData as GapInfo[]);

      // Check for existing attempt
      const { data: existingAttempt } = await supabase
        .from('student_attempts')
        .select('*')
        .eq('publication_id', publicationId)
        .eq('student_id', user.id)
        .eq('status', 'in_progress')
        .maybeSingle();

      if (existingAttempt) {
        setAttemptId(existingAttempt.id);
      }

      setLoading(false);
    };
    load();
  }, [user, publicationId]);

  const checkAnswer = (gap: GapInfo, answer: string): boolean => {
    const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const correct = normalize(gap.correct_answer);
    const studentAns = normalize(answer);
    if (correct === studentAns) return true;
    
    const accepted = Array.isArray(gap.accepted_answers) ? gap.accepted_answers : [];
    return accepted.some(a => normalize(String(a)) === studentAns);
  };

  const handleSubmit = async () => {
    if (!user || !publicationId || !assignment) return;
    setSubmitting(true);

    // Create attempt if not exists
    let currentAttemptId = attemptId;
    if (!currentAttemptId) {
      const { data: newAttempt, error } = await supabase.from('student_attempts').insert({
        publication_id: publicationId,
        student_id: user.id,
        attempt_number: 1,
        status: 'in_progress',
      }).select().single();

      if (error || !newAttempt) {
        toast({ title: 'Ошибка', description: error?.message, variant: 'destructive' });
        setSubmitting(false);
        return;
      }
      currentAttemptId = newAttempt.id;
      setAttemptId(currentAttemptId);
    }

    // Check answers
    const resultMap: Record<string, boolean> = {};
    let correct = 0;
    const answerInserts = gaps.map(g => {
      const studentAnswer = answers[g.id] || '';
      const isCorrect = checkAnswer(g, studentAnswer);
      resultMap[g.id] = isCorrect;
      if (isCorrect) correct++;
      return {
        attempt_id: currentAttemptId!,
        gap_id: g.id,
        student_answer: studentAnswer,
        is_correct: isCorrect,
      };
    });

    // Insert answers
    await supabase.from('student_answers').insert(answerInserts);

    // Update attempt
    await supabase.from('student_attempts').update({
      status: 'submitted',
      score: correct,
      max_score: gaps.length,
      submitted_at: new Date().toISOString(),
    }).eq('id', currentAttemptId!);

    setResults(resultMap);
    setScore({ score: correct, max: gaps.length });
    setSubmitting(false);
  };

  const renderText = () => {
    if (!assignment?.text_body) return null;
    const parts = assignment.text_body.split(/\{\{(.+?)\}\}/g);
    let gapIdx = 0;

    return parts.map((part: string, i: number) => {
      if (i % 2 === 0) {
        return <span key={i}>{part}</span>;
      }
      const gap = gaps[gapIdx];
      gapIdx++;
      if (!gap) return <span key={i}>[?]</span>;

      const isSubmitted = results !== null;
      const isCorrect = results?.[gap.id];

      return (
        <span key={i} className="inline-flex items-center mx-1 my-1">
          <Input
            className={`w-32 h-8 text-center text-sm font-medium inline-block ${
              isSubmitted
                ? isCorrect
                  ? 'border-success bg-success/10 text-success'
                  : 'border-destructive bg-destructive/10 text-destructive'
                : 'border-primary/30'
            }`}
            value={answers[gap.id] || ''}
            onChange={e => setAnswers(prev => ({ ...prev, [gap.id]: e.target.value }))}
            disabled={isSubmitted}
            placeholder={gap.hint_text || `${gapIdx}`}
          />
          {isSubmitted && !isCorrect && (
            <span className="text-xs text-success ml-1 font-medium">{gap.correct_answer}</span>
          )}
        </span>
      );
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 rounded-xl gradient-primary animate-bounce" />
      </div>
    );
  }

  if (!assignment) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-muted-foreground">Задание не найдено</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <h1 className="text-lg font-display font-bold text-foreground">{assignment.title}</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-3xl">
        {score && (
          <Card className={`shadow-card border-0 mb-6 ${score.score === score.max ? 'bg-success/5' : 'bg-warning/5'}`}>
            <CardContent className="pt-5 pb-4 text-center">
              <div className="text-3xl font-display font-bold text-foreground mb-1">
                {score.score} / {score.max}
              </div>
              <p className="text-muted-foreground">
                {score.score === score.max ? 'Отлично! Всё правильно! 🎉' : 'Проверьте ошибки ниже'}
              </p>
            </CardContent>
          </Card>
        )}

        {assignment.instruction && (
          <p className="text-muted-foreground italic mb-4">{assignment.instruction}</p>
        )}

        <Card className="shadow-card border-0">
          <CardContent className="pt-6">
            <div className="text-foreground leading-loose text-lg whitespace-pre-wrap">
              {renderText()}
            </div>
          </CardContent>
        </Card>

        {!results && (
          <Button variant="hero" size="lg" className="w-full mt-6" onClick={handleSubmit} disabled={submitting}>
            <Send className="w-4 h-4 mr-2" />
            {submitting ? 'Отправка...' : 'Отправить ответы'}
          </Button>
        )}

        {results && (
          <Button variant="outline" className="w-full mt-4" onClick={() => navigate('/')}>
            Вернуться к заданиям
          </Button>
        )}
      </main>
    </div>
  );
}
