import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { BookOpen, LogOut, Clock, CheckCircle2, AlertCircle, UserPlus } from 'lucide-react';

interface TaskItem {
  publication_id: string;
  title: string;
  instruction: string | null;
  status: 'pending' | 'in_progress' | 'submitted';
  score: number | null;
  max_score: number | null;
}

export default function StudentDashboard() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    const load = async () => {
      // Get student's classes
      const { data: memberships } = await supabase
        .from('class_students')
        .select('class_id')
        .eq('student_id', user.id);

      if (!memberships || memberships.length === 0) {
        setLoading(false);
        return;
      }

      const classIds = memberships.map(m => m.class_id);

      // Get publications for these classes
      const { data: publications } = await supabase
        .from('task_publications')
        .select('id, assignment_id, assignments(title, instruction)')
        .in('class_id', classIds);

      if (!publications || publications.length === 0) {
        setLoading(false);
        return;
      }

      // Get attempts
      const pubIds = publications.map(p => p.id);
      const { data: attempts } = await supabase
        .from('student_attempts')
        .select('*')
        .eq('student_id', user.id)
        .in('publication_id', pubIds);

      const attemptMap: Record<string, any> = {};
      attempts?.forEach(a => {
        if (!attemptMap[a.publication_id] || a.attempt_number > attemptMap[a.publication_id].attempt_number) {
          attemptMap[a.publication_id] = a;
        }
      });

      const taskItems: TaskItem[] = publications.map(p => {
        const a = attemptMap[p.id];
        const assignment = p.assignments as any;
        return {
          publication_id: p.id,
          title: assignment?.title || 'Задание',
          instruction: assignment?.instruction || null,
          status: a ? (a.status === 'submitted' || a.status === 'graded' ? 'submitted' : 'in_progress') : 'pending',
          score: a?.score ?? null,
          max_score: a?.max_score ?? null,
        };
      });

      setTasks(taskItems);
      setLoading(false);
    };
    load();
  }, [user]);

  const pending = tasks.filter(t => t.status === 'pending').length;
  const inProgress = tasks.filter(t => t.status === 'in_progress').length;
  const completed = tasks.filter(t => t.status === 'submitted').length;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl gradient-primary flex items-center justify-center">
              <BookOpen className="w-5 h-5 text-primary-foreground" />
            </div>
            <h1 className="text-xl font-display font-bold text-foreground">EngTask</h1>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => navigate('/join')}>
              <UserPlus className="w-4 h-4 mr-1" /> Класс
            </Button>
            <Button variant="ghost" size="icon" onClick={signOut}>
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-3xl">
        <div className="mb-8 animate-fade-in">
          <h2 className="text-2xl font-display font-bold text-foreground">Мои задания 📚</h2>
          <p className="text-muted-foreground mt-1">Выполняйте задания от учителя</p>
        </div>

        <div className="grid grid-cols-3 gap-4 mb-8">
          <Card className="shadow-card border-0">
            <CardContent className="pt-5 pb-4 text-center">
              <Clock className="w-5 h-5 text-warning mx-auto mb-1" />
              <p className="text-xl font-display font-bold text-foreground">{pending}</p>
              <p className="text-xs text-muted-foreground">Ожидают</p>
            </CardContent>
          </Card>
          <Card className="shadow-card border-0">
            <CardContent className="pt-5 pb-4 text-center">
              <AlertCircle className="w-5 h-5 text-info mx-auto mb-1" />
              <p className="text-xl font-display font-bold text-foreground">{inProgress}</p>
              <p className="text-xs text-muted-foreground">В процессе</p>
            </CardContent>
          </Card>
          <Card className="shadow-card border-0">
            <CardContent className="pt-5 pb-4 text-center">
              <CheckCircle2 className="w-5 h-5 text-success mx-auto mb-1" />
              <p className="text-xl font-display font-bold text-foreground">{completed}</p>
              <p className="text-xs text-muted-foreground">Выполнено</p>
            </CardContent>
          </Card>
        </div>

        <section>
          <h3 className="text-lg font-display font-semibold text-foreground mb-4">Назначенные задания</h3>
          {loading ? (
            <div className="flex justify-center py-12">
              <div className="w-8 h-8 rounded-xl gradient-primary animate-bounce" />
            </div>
          ) : tasks.length === 0 ? (
            <Card className="shadow-card border-0">
              <CardContent className="py-12 text-center">
                <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-4">
                  <BookOpen className="w-8 h-8 text-muted-foreground" />
                </div>
                <p className="text-muted-foreground font-display">Нет назначенных заданий</p>
                <p className="text-sm text-muted-foreground mt-1">Присоединитесь к классу, чтобы получить задания</p>
                <Button variant="hero" className="mt-4" onClick={() => navigate('/join')}>
                  <UserPlus className="w-4 h-4 mr-2" /> Присоединиться к классу
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {tasks.map(t => (
                <Card
                  key={t.publication_id}
                  className="shadow-card border-0 cursor-pointer hover:shadow-elevated transition-shadow"
                  onClick={() => t.status !== 'submitted' && navigate(`/task/${t.publication_id}`)}
                >
                  <CardContent className="pt-5 pb-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-display font-bold text-foreground">{t.title}</h4>
                        {t.instruction && <p className="text-sm text-muted-foreground mt-0.5 italic">{t.instruction}</p>}
                      </div>
                      {t.status === 'submitted' ? (
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-5 h-5 text-success" />
                          <span className="font-display font-bold text-foreground">{t.score}/{t.max_score}</span>
                        </div>
                      ) : (
                        <Button variant="hero" size="sm">
                          {t.status === 'in_progress' ? 'Продолжить' : 'Начать'}
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
