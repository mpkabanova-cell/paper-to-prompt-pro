import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ArrowLeft, CheckCircle2, XCircle } from 'lucide-react';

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

export default function ResultsPage() {
  const { assignmentId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [attempts, setAttempts] = useState<AttemptRow[]>([]);
  const [assignmentTitle, setAssignmentTitle] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user || !assignmentId) return;

    const load = async () => {
      // Get assignment
      const { data: assignment } = await supabase.from('assignments').select('title').eq('id', assignmentId).maybeSingle();
      if (assignment) setAssignmentTitle(assignment.title);

      // Get publications for this assignment
      const { data: pubs } = await supabase.from('task_publications').select('id').eq('assignment_id', assignmentId);
      if (!pubs || pubs.length === 0) { setLoading(false); return; }

      const pubIds = pubs.map(p => p.id);
      const { data: attemptsData } = await supabase
        .from('student_attempts')
        .select('*')
        .in('publication_id', pubIds)
        .order('submitted_at', { ascending: false });

      if (attemptsData) {
        // Get student names
        const studentIds = [...new Set(attemptsData.map(a => a.student_id))];
        const { data: profiles } = await supabase
          .from('profiles')
          .select('user_id, full_name')
          .in('user_id', studentIds.length > 0 ? studentIds : ['none']);

        const nameMap: Record<string, string> = {};
        profiles?.forEach(p => { nameMap[p.user_id] = p.full_name; });

        setAttempts(attemptsData.map(a => ({
          ...a,
          profile_name: nameMap[a.student_id] || 'Ученик',
        })));
      }
      setLoading(false);
    };
    load();
  }, [user, assignmentId]);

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
            {attempts.map(a => (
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
                      {a.status === 'submitted' || a.status === 'graded' ? (
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-5 h-5 text-success" />
                          <span className="font-display font-bold text-foreground">{a.score}/{a.max_score}</span>
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground italic">В процессе</span>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
