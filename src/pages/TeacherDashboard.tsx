import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import {
  FileText, Users, Plus, CheckCircle2, LogOut, BookOpen, FolderOpen
} from 'lucide-react';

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
            <Button variant="ghost" size="sm" onClick={() => navigate('/assignments')}>
              <FolderOpen className="w-4 h-4 mr-1" /> Библиотека
            </Button>
            <Button variant="ghost" size="sm" onClick={() => navigate('/classes')}>
              <Users className="w-4 h-4 mr-1" /> Классы
            </Button>
            <Button variant="ghost" size="icon" onClick={signOut}>
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-4xl">
        <div className="mb-8">
          <h2 className="text-2xl font-display font-bold text-foreground">Добро пожаловать! 👋</h2>
          <p className="text-muted-foreground mt-1">Создайте интерактивное задание за пару минут</p>
        </div>

        {/* Big CTA — единый конструктор */}
        <button
          onClick={() => navigate('/create')}
          className="w-full mb-8 p-6 rounded-2xl gradient-hero text-left flex items-center gap-4 shadow-elevated hover:opacity-95 transition-opacity group"
        >
          <div className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center group-hover:scale-110 transition-transform">
            <Plus className="w-8 h-8 text-primary-foreground" />
          </div>
          <div>
            <p className="font-display font-bold text-primary-foreground text-lg">Конструктор заданий</p>
            <p className="text-primary-foreground/80 text-sm">Пропуски · Тесты · Соединение · Порядок слов · Аудирование · OCR из фото</p>
          </div>
        </button>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4 mb-8">
          <Card className="shadow-card border-0 cursor-pointer hover:shadow-elevated transition-shadow" onClick={() => navigate('/assignments')}>
            <CardContent className="pt-5 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                  <FileText className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <p className="text-2xl font-display font-bold text-foreground">{stats.assignments}</p>
                  <p className="text-xs text-muted-foreground">Заданий</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="shadow-card border-0 cursor-pointer hover:shadow-elevated transition-shadow" onClick={() => navigate('/classes')}>
            <CardContent className="pt-5 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center">
                  <Users className="w-5 h-5 text-accent" />
                </div>
                <div>
                  <p className="text-2xl font-display font-bold text-foreground">{stats.students}</p>
                  <p className="text-xs text-muted-foreground">Учеников</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="shadow-card border-0">
            <CardContent className="pt-5 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-success/10 flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5 text-success" />
                </div>
                <div>
                  <p className="text-2xl font-display font-bold text-foreground">{stats.completed}</p>
                  <p className="text-xs text-muted-foreground">Выполнено</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Recent assignments */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-display font-semibold text-foreground">Последние задания</h3>
            <Button variant="ghost" size="sm" onClick={() => navigate('/assignments')}>Библиотека →</Button>
          </div>
          {recentAssignments.length === 0 ? (
            <Card className="shadow-card border-0">
              <CardContent className="py-12 text-center">
                <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-4">
                  <Plus className="w-8 h-8 text-muted-foreground" />
                </div>
                <p className="text-muted-foreground font-display">Пока нет заданий</p>
                <p className="text-sm text-muted-foreground mt-1">Нажмите «Конструктор заданий» выше</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {recentAssignments.map(a => (
                <Card key={a.id} className="shadow-card border-0 cursor-pointer hover:shadow-elevated transition-shadow" onClick={() => navigate('/assignments')}>
                  <CardContent className="pt-4 pb-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-display font-bold text-foreground text-sm">{a.title}</h4>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-medium">
                            {taskTypeLabel[a.task_type] || a.task_type}
                          </span>
                          <span className="text-xs text-muted-foreground">{new Date(a.created_at).toLocaleDateString('ru')}</span>
                        </div>
                      </div>
                      <span className={`text-xs px-2 py-1 rounded-full ${a.status === 'published' ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'}`}>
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
