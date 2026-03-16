import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Send, FileText, Plus } from 'lucide-react';

interface Assignment {
  id: string;
  title: string;
  status: string;
  task_type: string;
  created_at: string;
  description: string | null;
}

interface ClassItem {
  id: string;
  title: string;
}

export default function AssignmentsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [publishDialog, setPublishDialog] = useState<string | null>(null);
  const [selectedClass, setSelectedClass] = useState('');
  const [attemptsLimit, setAttemptsLimit] = useState('1');
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      supabase.from('assignments').select('*').eq('teacher_id', user.id).order('created_at', { ascending: false }),
      supabase.from('classes').select('id, title').eq('teacher_id', user.id),
    ]).then(([aRes, cRes]) => {
      if (aRes.data) setAssignments(aRes.data);
      if (cRes.data) setClasses(cRes.data);
      setLoading(false);
    });
  }, [user]);

  const handlePublish = async () => {
    if (!user || !publishDialog || !selectedClass) return;
    setPublishing(true);

    // Update status to published
    await supabase.from('assignments').update({ status: 'published' }).eq('id', publishDialog);

    const { error } = await supabase.from('task_publications').insert({
      assignment_id: publishDialog,
      teacher_id: user.id,
      class_id: selectedClass,
      attempts_limit: parseInt(attemptsLimit) || 1,
    });

    if (error) {
      toast({ title: 'Ошибка публикации', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Задание опубликовано! 🎉' });
      setPublishDialog(null);
      // Refresh
      const { data } = await supabase.from('assignments').select('*').eq('teacher_id', user.id).order('created_at', { ascending: false });
      if (data) setAssignments(data);
    }
    setPublishing(false);
  };

  const statusLabel: Record<string, string> = { draft: 'Черновик', published: 'Опубликовано', archived: 'В архиве' };
  const statusVariant = (s: string) => s === 'published' ? 'default' as const : 'secondary' as const;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <h1 className="text-xl font-display font-bold text-foreground">Мои задания</h1>
          </div>
          <Button variant="hero" size="sm" onClick={() => navigate('/create')}>
            <Plus className="w-4 h-4 mr-1" /> Создать
          </Button>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-3xl">
        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 rounded-xl gradient-primary animate-bounce" />
          </div>
        ) : assignments.length === 0 ? (
          <Card className="shadow-card border-0">
            <CardContent className="py-12 text-center">
              <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-4">
                <FileText className="w-8 h-8 text-muted-foreground" />
              </div>
              <p className="text-muted-foreground font-display">Нет заданий</p>
              <Button variant="hero" className="mt-4" onClick={() => navigate('/create')}>Создать первое задание</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {assignments.map(a => (
              <Card key={a.id} className="shadow-card border-0">
                <CardContent className="pt-5 pb-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-display font-bold text-foreground">{a.title}</h3>
                      <div className="flex items-center gap-2 mt-1">
                        <Badge variant={statusVariant(a.status)}>{statusLabel[a.status] || a.status}</Badge>
                        <span className="text-xs text-muted-foreground">{new Date(a.created_at).toLocaleDateString('ru')}</span>
                      </div>
                    </div>
                    {a.status === 'draft' && (
                      <Button variant="outline" size="sm" onClick={() => { setPublishDialog(a.id); setSelectedClass(''); }}>
                        <Send className="w-4 h-4 mr-1" /> Назначить
                      </Button>
                    )}
                    {a.status === 'published' && (
                      <Button variant="outline" size="sm" onClick={() => navigate(`/results/${a.id}`)}>
                        Результаты
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <Dialog open={!!publishDialog} onOpenChange={(v) => !v && setPublishDialog(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="font-display">Назначить задание</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              {classes.length === 0 ? (
                <div className="text-center py-4">
                  <p className="text-muted-foreground mb-3">Сначала создайте класс</p>
                  <Button variant="hero" onClick={() => navigate('/classes')}>Создать класс</Button>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label>Класс</Label>
                    <Select value={selectedClass} onValueChange={setSelectedClass}>
                      <SelectTrigger><SelectValue placeholder="Выберите класс" /></SelectTrigger>
                      <SelectContent>
                        {classes.map(c => <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Количество попыток</Label>
                    <Input type="number" min="1" max="10" value={attemptsLimit} onChange={e => setAttemptsLimit(e.target.value)} />
                  </div>
                  <Button variant="hero" className="w-full" onClick={handlePublish} disabled={publishing || !selectedClass}>
                    {publishing ? 'Публикация...' : 'Опубликовать'}
                  </Button>
                </>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}
