import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, CheckCircle2, XCircle, ChevronDown, ChevronUp, Eye } from 'lucide-react';

interface AttemptRow {
  id: string;
  student_id: string;
  score: number | null;
  max_score: number | null;
  status: string;
  submitted_at: string | null;
  attempt_number: number;
  profile_name?: string;
}

interface StudentAnswer {
  gap_id: string;
  student_answer: string | null;
  is_correct: boolean | null;
  gap_correct: string;
  gap_placeholder: string | null;
  gap_order: number;
}

export default function ResultsPage() {
  const { assignmentId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [attempts, setAttempts] = useState<AttemptRow[]>([]);
  const [assignmentTitle, setAssignmentTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [expandedAttempt, setExpandedAttempt] = useState<string | null>(null);
  const [attemptAnswers, setAttemptAnswers] = useState<Record<string, StudentAnswer[]>>({});
  const [loadingAnswers, setLoadingAnswers] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !assignmentId) return;
    const load = async () => {
      const { data: assignment } = await supabase.from('assignments').select('title').eq('id', assignmentId).maybeSingle();
      if (assignment) setAssignmentTitle(assignment.title);

      const { data: pubs } = await supabase.from('task_publications').select('id').eq('assignment_id', assignmentId);
      if (!pubs || pubs.length === 0) { setLoading(false); return; }

      const pubIds = pubs.map(p => p.id);
      const { data: attemptsData } = await supabase
        .from('student_attempts').select('*').in('publication_id', pubIds)
        .order('submitted_at', { ascending: false });

      if (attemptsData) {
        const studentIds = [...new Set(attemptsData.map(a => a.student_id))];
        const { data: profiles } = await supabase
          .from('profiles').select('user_id, full_name')
          .in('user_id', studentIds.length > 0 ? studentIds : ['none']);
        const nameMap: Record<string, string> = {};
        profiles?.forEach(p => { nameMap[p.user_id] = p.full_name; });
        setAttempts(attemptsData.map(a => ({ ...a, profile_name: nameMap[a.student_id] || 'Ученик' })));
      }
      setLoading(false);
    };
    load();
  }, [user, assignmentId]);

  const loadAnswers = async (attemptId: string) => {
    if (attemptAnswers[attemptId]) {
      setExpandedAttempt(expandedAttempt === attemptId ? null : attemptId);
      return;
    }
    setLoadingAnswers(attemptId);
    const { data: answers } = await supabase
      .from('student_answers').select('gap_id, student_answer, is_correct').eq('attempt_id', attemptId);

    if (answers) {
      const gapIds = answers.map(a => a.gap_id);
      const { data: gapsData } = await supabase
        .from('gaps').select('id, correct_answer, placeholder_text, gap_order')
        .in('id', gapIds.length > 0 ? gapIds : ['none']);

      const gapMap: Record<string, { correct: string; placeholder: string | null; order: number }> = {};
      gapsData?.forEach(g => { gapMap[g.id] = { correct: g.correct_answer, placeholder: g.placeholder_text, order: g.gap_order }; });

      const detailed: StudentAnswer[] = answers.map(a => ({
        gap_id: a.gap_id,
        student_answer: a.student_answer,
        is_correct: a.is_correct,
        gap_correct: gapMap[a.gap_id]?.correct || '?',
        gap_placeholder: gapMap[a.gap_id]?.placeholder || null,
        gap_order: gapMap[a.gap_id]?.order || 0,
      })).sort((a, b) => a.gap_order - b.gap_order);

      setAttemptAnswers(prev => ({ ...prev, [attemptId]: detailed }));
    }
    setExpandedAttempt(attemptId);
    setLoadingAnswers(null);
  };

  const scorePercent = (a: AttemptRow) => a.max_score ? Math.round(((a.score || 0) / a.max_score) * 100) : 0;

  return (
    <div className="min-h-screen bg-background safe-bottom">
      <header className="border-b border-border/50 bg-card/80 backdrop-blur-xl sticky top-0 z-20">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/assignments')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-display font-extrabold text-foreground truncate">Результаты</h1>
            <p className="text-xs sm:text-sm text-muted-foreground truncate">{assignmentTitle}</p>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 sm:py-8 max-w-3xl">
        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 rounded-xl gradient-primary animate-bounce" />
          </div>
        ) : attempts.length === 0 ? (
          <Card className="shadow-card border-0">
            <CardContent className="py-12 text-center">
              <p className="text-muted-foreground font-display">Ещё нет ответов</p>
              <p className="text-sm text-muted-foreground mt-1">Когда ученики выполнят задание, результаты появятся здесь</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {attempts.map(a => {
              const pct = scorePercent(a);
              const isExpanded = expandedAttempt === a.id;
              const answers = attemptAnswers[a.id];
              return (
                <Card key={a.id} className="shadow-card border-0">
                  <CardContent className="pt-5 pb-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-display font-bold text-foreground">{a.profile_name}</h3>
                        <p className="text-sm text-muted-foreground">
                          Попытка {a.attempt_number} • {a.submitted_at ? new Date(a.submitted_at).toLocaleString('ru') : 'В процессе'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {(a.status === 'submitted' || a.status === 'graded') ? (
                          <>
                            <Badge variant={pct >= 80 ? 'default' : pct >= 50 ? 'secondary' : 'destructive'}>
                              {a.score}/{a.max_score} ({pct}%)
                            </Badge>
                            <Button variant="ghost" size="icon" className="w-8 h-8"
                              onClick={() => loadAnswers(a.id)} disabled={loadingAnswers === a.id}>
                              {loadingAnswers === a.id
                                ? <div className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                                : isExpanded ? <ChevronUp className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </Button>
                          </>
                        ) : (
                          <span className="text-sm text-muted-foreground italic">В процессе</span>
                        )}
                      </div>
                    </div>

                    {/* Expanded answers */}
                    {isExpanded && answers && (
                      <div className="mt-4 border-t border-border pt-3 space-y-2">
                        {answers.map((ans, i) => (
                          <div key={ans.gap_id} className={`flex items-start gap-2 p-2 rounded-lg ${ans.is_correct ? 'bg-success/5' : 'bg-destructive/5'}`}>
                            <span className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${ans.is_correct ? 'bg-success text-primary-foreground' : 'bg-destructive text-primary-foreground'}`}>
                              {ans.is_correct ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs text-muted-foreground">#{i + 1}</span>
                                {ans.gap_placeholder && <span className="text-xs text-muted-foreground">{ans.gap_placeholder}</span>}
                              </div>
                              <div className="flex items-center gap-2 mt-0.5">
                                <span className={`text-sm font-semibold ${ans.is_correct ? 'text-success' : 'text-destructive'}`}>
                                  {ans.student_answer || '(пусто)'}
                                </span>
                                {!ans.is_correct && (
                                  <span className="text-xs text-success font-medium">→ {ans.gap_correct}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
