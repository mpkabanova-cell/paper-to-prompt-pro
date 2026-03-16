import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import {
  Camera, FileText, PenLine, Headphones, Users, BarChart3,
  Plus, Clock, CheckCircle2, Sparkles, LogOut, BookOpen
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
        supabase.from('assignments').select('id, title, status, created_at').eq('teacher_id', user.id).order('created_at', { ascending: false }).limit(5),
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

  const quickActions = [
    { icon: PenLine, label: 'Вручную', description: 'Создать с нуля', color: 'gradient-accent', onClick: () => navigate('/create') },
    { icon: Sparkles, label: 'С помощью ИИ', description: 'ИИ предложит пропуски', color: 'gradient-hero', onClick: () => navigate('/create') },
    { icon: Camera, label: 'Из фото', description: 'Загрузить фото учебника', color: 'gradient-primary', onClick: () => navigate('/ocr') },
    { icon: Headphones, label: 'С аудио', description: 'Аудирование с пропусками', color: 'gradient-warm', onClick: () => navigate('/create?mode=listening') },
  ];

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
            <Button variant="ghost" size="sm" onClick={() => navigate('/assignments')}>Задания</Button>
            <Button variant="ghost" size="sm" onClick={() => navigate('/classes')}>Классы</Button>
            <Button variant="ghost" size="icon" onClick={signOut}>
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-6xl">
        <div className="mb-8 animate-fade-in">
          <h2 className="text-2xl font-display font-bold text-foreground">Добро пожаловать! 👋</h2>
          <p className="text-muted-foreground mt-1">Создайте интерактивное задание за пару минут</p>
        </div>

        <section className="mb-10">
          <h3 className="text-lg font-display font-semibold text-foreground mb-4">Создать задание</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {quickActions.map((action) => (
              <button
                key={action.label}
                onClick={action.onClick}
                className="group flex flex-col items-center gap-3 p-6 rounded-2xl bg-card border border-border shadow-card hover:shadow-elevated transition-all duration-200 hover:-translate-y-0.5"
              >
                <div className={`w-12 h-12 rounded-xl ${action.color} flex items-center justify-center group-hover:scale-110 transition-transform`}>
                  <action.icon className="w-6 h-6 text-primary-foreground" />
                </div>
                <div className="text-center">
                  <p className="font-display font-semibold text-foreground text-sm">{action.label}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{action.description}</p>
                </div>
              </button>
            ))}
          </div>
        </section>

        <div className="grid md:grid-cols-3 gap-6 mb-10">
          <Card className="shadow-card border-0">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                  <FileText className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <p className="text-2xl font-display font-bold text-foreground">{stats.assignments}</p>
                  <p className="text-sm text-muted-foreground">Заданий</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="shadow-card border-0">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center">
                  <Users className="w-5 h-5 text-accent" />
                </div>
                <div>
                  <p className="text-2xl font-display font-bold text-foreground">{stats.students}</p>
                  <p className="text-sm text-muted-foreground">Учеников</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="shadow-card border-0">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-success/10 flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5 text-success" />
                </div>
                <div>
                  <p className="text-2xl font-display font-bold text-foreground">{stats.completed}</p>
                  <p className="text-sm text-muted-foreground">Выполнено</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <section>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-display font-semibold text-foreground">Последние задания</h3>
            <Button variant="ghost" size="sm" onClick={() => navigate('/assignments')}>Все задания →</Button>
          </div>
          {recentAssignments.length === 0 ? (
            <Card className="shadow-card border-0">
              <CardContent className="py-12 text-center">
                <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-4">
                  <Plus className="w-8 h-8 text-muted-foreground" />
                </div>
                <p className="text-muted-foreground font-display">Пока нет заданий</p>
                <p className="text-sm text-muted-foreground mt-1">Создайте первое задание, используя кнопки выше</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {recentAssignments.map(a => (
                <Card key={a.id} className="shadow-card border-0 cursor-pointer hover:shadow-elevated transition-shadow" onClick={() => navigate('/assignments')}>
                  <CardContent className="pt-5 pb-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-display font-bold text-foreground">{a.title}</h4>
                        <p className="text-xs text-muted-foreground mt-1">{new Date(a.created_at).toLocaleDateString('ru')}</p>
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
