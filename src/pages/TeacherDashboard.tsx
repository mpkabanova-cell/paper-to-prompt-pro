import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import {
  FileText, Users, Plus, CheckCircle2, LogOut, BookOpen,
  FolderOpen, BarChart3, Sparkles, UserCheck
} from 'lucide-react';
import { ru } from '@/lib/pluralize';

export default function TeacherDashboard() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState({ assignments: 0, students: 0, completed: 0 });
  const [recentAssignments, setRecentAssignments] = useState<any[]>([]);

  useEffect(() => {
    if (!user) return;
    const load = async () => {
      const [aRes, cRes] = await Promise.all([
        supabase.from('assignments').select('id, title, status, task_type, created_at').eq('teacher_id', user.id).order('created_at', { ascending: false }).limit(5),
        supabase.from('classes').select('id').eq('teacher_id', user.id),
      ]);
      if (aRes.data) {
        setRecentAssignments(aRes.data);
        setStats(prev => ({ ...prev, assignments: aRes.data!.length }));
      }
      if (cRes.data && cRes.data.length > 0) {
        const classIds = cRes.data.map(c => c.id);
        const { count } = await supabase.from('class_students').select('id', { count: 'exact', head: true }).in('class_id', classIds);
        setStats(prev => ({ ...prev, students: count || 0 }));
      }
    };
    load();
  }, [user]);

  const taskTypeLabel: Record<string, string> = {
    fill_gaps: 'Пропуски',
    listening: 'Аудирование',
    multiple_choice: 'Тест',
    matching: 'Соединение',
    word_order: 'Порядок слов',
  };

  return (
    <div className="min-h-screen bg-background safe-bottom">
      {/* Header with glass effect */}
      <header className="border-b border-border/50 bg-card/80 backdrop-blur-xl sticky top-0 z-20 safe-top">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl gradient-hero flex items-center justify-center shadow-sm">
              <Sparkles className="w-4.5 h-4.5 text-primary-foreground" />
            </div>
            <h1 className="text-lg sm:text-xl font-display font-extrabold text-foreground tracking-tight">EngTask</h1>
          </div>
          <div className="flex items-center gap-0.5 sm:gap-1">
            <Button variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={() => navigate('/assignments')}>
              <FolderOpen className="w-4 h-4 mr-1" /> Библиотека
            </Button>
            <Button variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={() => navigate('/classes')}>
              <Users className="w-4 h-4 mr-1" /> Классы
            </Button>
            <Button variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={() => navigate('/students')}>
              <UserCheck className="w-4 h-4 mr-1" /> Ученики
            </Button>
            <Button variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={() => navigate('/analytics')}>
              <BarChart3 className="w-4 h-4 mr-1" /> Аналитика
            </Button>
            <Button variant="ghost" size="icon" onClick={signOut}>
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 sm:py-8 max-w-4xl">
        <div className="mb-6 sm:mb-8 animate-fade-in">
          <h2 className="text-xl sm:text-2xl font-display font-extrabold text-foreground">Добро пожаловать! 👋</h2>
          <p className="text-muted-foreground mt-1 text-sm">Создайте интерактивное задание за пару минут</p>
        </div>

        {/* Big CTA */}
        <button
          onClick={() => navigate('/create')}
          className="w-full mb-6 sm:mb-8 p-5 sm:p-6 rounded-2xl gradient-hero text-left flex items-center gap-4 shadow-elevated hover:shadow-glow transition-all duration-300 group active:scale-[0.99] animate-slide-up"
        >
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/20 flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
            <Plus className="w-6 h-6 sm:w-8 sm:h-8 text-primary-foreground" />
          </div>
          <div>
            <p className="font-display font-extrabold text-primary-foreground text-base sm:text-lg">Конструктор заданий</p>
            <p className="text-primary-foreground/75 text-xs sm:text-sm mt-0.5">Пропуски · Тесты · Соединение · Порядок слов · Аудирование</p>
          </div>
        </button>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4 mb-6 sm:mb-8">
          <Card className="shadow-card border-0 cursor-pointer hover:shadow-elevated transition-all duration-200 active:scale-[0.98] overflow-hidden" onClick={() => navigate('/assignments')}>
            <div className="h-0.5 gradient-primary" />
            <CardContent className="pt-4 sm:pt-5 pb-3 sm:pb-4 px-3 sm:px-6">
              <div className="flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-3">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                  <FileText className="w-4 h-4 sm:w-5 sm:h-5 text-primary" />
                </div>
                <div className="text-center sm:text-left">
                  <p className="text-xl sm:text-2xl font-display font-extrabold text-foreground">{stats.assignments}</p>
                  <p className="text-[10px] sm:text-xs text-muted-foreground">{stats.assignments === 0 ? 'Заданий' : ru.assignment(stats.assignments).replace(/^\d+\s/, '')}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="shadow-card border-0 cursor-pointer hover:shadow-elevated transition-all duration-200 active:scale-[0.98] overflow-hidden" onClick={() => navigate('/classes')}>
            <div className="h-0.5 gradient-accent" />
            <CardContent className="pt-4 sm:pt-5 pb-3 sm:pb-4 px-3 sm:px-6">
              <div className="flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-3">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-accent/10 flex items-center justify-center">
                  <Users className="w-4 h-4 sm:w-5 sm:h-5 text-accent" />
                </div>
                <div className="text-center sm:text-left">
                  <p className="text-xl sm:text-2xl font-display font-extrabold text-foreground">{stats.students}</p>
                  <p className="text-[10px] sm:text-xs text-muted-foreground">{stats.students === 0 ? 'Учеников' : ru.student(stats.students).replace(/^\d+\s/, '')}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="shadow-card border-0 overflow-hidden cursor-pointer hover:shadow-elevated transition-all duration-200 active:scale-[0.98]" onClick={() => navigate('/analytics')}>
            <div className="h-0.5 gradient-warm" />
            <CardContent className="pt-4 sm:pt-5 pb-3 sm:pb-4 px-3 sm:px-6">
              <div className="flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-3">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-success/10 flex items-center justify-center">
                  <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5 text-success" />
                </div>
                <div className="text-center sm:text-left">
                  <p className="text-xl sm:text-2xl font-display font-extrabold text-foreground">{stats.completed}</p>
                  <p className="text-[10px] sm:text-xs text-muted-foreground">Аналитика</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Mobile nav pills */}
        <div className="flex sm:hidden gap-2 mb-6 overflow-x-auto scrollbar-hide -mx-4 px-4">
          <Button variant="outline" size="sm" className="shrink-0 rounded-full" onClick={() => navigate('/assignments')}>
            <FolderOpen className="w-3.5 h-3.5 mr-1.5" /> Библиотека
          </Button>
          <Button variant="outline" size="sm" className="shrink-0 rounded-full" onClick={() => navigate('/classes')}>
            <Users className="w-3.5 h-3.5 mr-1.5" /> Классы
          </Button>
          <Button variant="outline" size="sm" className="shrink-0 rounded-full" onClick={() => navigate('/students')}>
            <UserCheck className="w-3.5 h-3.5 mr-1.5" /> Ученики
          </Button>
          <Button variant="outline" size="sm" className="shrink-0 rounded-full" onClick={() => navigate('/analytics')}>
            <BarChart3 className="w-3.5 h-3.5 mr-1.5" /> Аналитика
          </Button>
        </div>

        {/* Recent assignments */}
        <section>
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <h3 className="text-base sm:text-lg font-display font-bold text-foreground">Последние задания</h3>
            <Button variant="ghost" size="sm" className="text-xs sm:text-sm" onClick={() => navigate('/assignments')}>Все →</Button>
          </div>
          {recentAssignments.length === 0 ? (
            <Card className="shadow-card border-0">
              <CardContent className="py-10 sm:py-12 text-center">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-3 sm:mb-4">
                  <Plus className="w-7 h-7 sm:w-8 sm:h-8 text-muted-foreground" />
                </div>
                <p className="text-muted-foreground font-display font-semibold">Пока нет заданий</p>
                <p className="text-xs sm:text-sm text-muted-foreground mt-1">Нажмите «Конструктор заданий» выше</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2.5 sm:space-y-3">
              {recentAssignments.map((a, i) => (
                <Card key={a.id}
                  className="shadow-card border-0 cursor-pointer hover:shadow-elevated transition-all duration-200 active:scale-[0.99]"
                  style={{ animationDelay: `${i * 80}ms` }}
                  onClick={() => navigate(`/edit/${a.id}`)}>
                  <CardContent className="pt-3.5 sm:pt-4 pb-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h4 className="font-display font-bold text-foreground text-sm truncate">{a.title}</h4>
                        <div className="flex items-center gap-1.5 sm:gap-2 mt-1 flex-wrap">
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-semibold">
                            {taskTypeLabel[a.task_type] || a.task_type}
                          </span>
                          <span className="text-[10px] sm:text-xs text-muted-foreground">{new Date(a.created_at).toLocaleDateString('ru')}</span>
                        </div>
                      </div>
                      <span className={`text-[10px] sm:text-xs px-2 py-1 rounded-full font-semibold shrink-0 ${a.status === 'published' ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'}`}>
                        {a.status === 'published' ? 'Опубликовано' : 'Черновик'}
                      </span>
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
