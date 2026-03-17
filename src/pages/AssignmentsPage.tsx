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
import {
  ArrowLeft, Send, FileText, Plus, MoreVertical,
  Pencil, Copy, Trash2, BarChart3
} from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuTrigger, DropdownMenuSeparator
} from '@/components/ui/dropdown-menu';

interface Assignment {
  id: string;
  title: string;
  status: string;
  task_type: string;
  created_at: string;
  description: string | null;
  text_body: string | null;
  instruction: string | null;
  settings_json: any;
  audio_url: string | null;
}

interface ClassItem {
  id: string;
  title: string;
}

const taskTypeLabel: Record<string, string> = {
  fill_gaps: 'Пропуски',
  listening: 'Аудирование',
  multiple_choice: 'Тест',
  matching: 'Соединение',
  word_order: 'Порядок слов',
};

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
  const [deleteDialog, setDeleteDialog] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchAssignments = async () => {
    if (!user) return;
    const { data } = await supabase.from('assignments').select('*').eq('teacher_id', user.id).order('created_at', { ascending: false });
    if (data) setAssignments(data);
  };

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
    await supabase.from('assignments').update({ status: 'published' }).eq('id', publishDialog);
    const { error } = await supabase.from('task_publications').insert({
      assignment_id: publishDialog, teacher_id: user.id,
      class_id: selectedClass, attempts_limit: parseInt(attemptsLimit) || 1,
    });
    if (error) {
      toast({ title: 'Ошибка публикации', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Задание опубликовано! 🎉' });
      setPublishDialog(null);
      fetchAssignments();
    }
    setPublishing(false);
  };

  const handleDuplicate = async (a: Assignment) => {
    if (!user) return;
    // Copy assignment
    const { data: newA, error } = await supabase.from('assignments').insert({
      teacher_id: user.id, title: `${a.title} (копия)`,
      instruction: a.instruction, text_body: a.text_body,
      task_type: a.task_type as any, status: 'draft' as const,
      settings_json: a.settings_json, audio_url: a.audio_url,
    } as any).select().single();
    if (error || !newA) { toast({ title: 'Ошибка', variant: 'destructive' }); return; }
    // Copy gaps
    const { data: oldGaps } = await supabase.from('gaps').select('*').eq('assignment_id', a.id);
    if (oldGaps && oldGaps.length > 0) {
      const gapInserts = oldGaps.map(g => ({
        assignment_id: (newA as any).id, gap_order: g.gap_order,
        correct_answer: g.correct_answer, accepted_answers: g.accepted_answers,
        hint_text: g.hint_text, check_mode: g.check_mode,
        placeholder_text: g.placeholder_text, score_weight: g.score_weight,
      }));
      await supabase.from('gaps').insert(gapInserts);
    }
    toast({ title: 'Копия создана ✨' });
    fetchAssignments();
  };

  const handleDelete = async () => {
    if (!deleteDialog) return;
    setDeleting(true);
    // Delete gaps first
    await supabase.from('gaps').delete().eq('assignment_id', deleteDialog);
    // Delete publications
    await supabase.from('task_publications').delete().eq('assignment_id', deleteDialog);
    // Delete assignment
    const { error } = await supabase.from('assignments').delete().eq('id', deleteDialog);
    if (error) {
      toast({ title: 'Ошибка удаления', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Задание удалено' });
      setDeleteDialog(null);
      fetchAssignments();
    }
    setDeleting(false);
  };

  const statusLabel: Record<string, string> = { draft: 'Черновик', published: 'Опубликовано', archived: 'В архиве' };
  const statusVariant = (s: string) => s === 'published' ? 'default' as const : 'secondary' as const;

  return (
    <div className="min-h-screen bg-background safe-bottom">
      <header className="border-b border-border/50 bg-card/80 backdrop-blur-xl sticky top-0 z-20">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <h1 className="text-lg sm:text-xl font-display font-extrabold text-foreground">Мои задания</h1>
          </div>
          <Button variant="hero" size="sm" onClick={() => navigate('/create')}>
            <Plus className="w-4 h-4 mr-1" /> <span className="hidden sm:inline">Создать</span>
          </Button>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 sm:py-8 max-w-3xl">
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
              <Card key={a.id} className="shadow-card border-0 cursor-pointer hover:shadow-lg transition-shadow" onClick={() => navigate(`/edit/${a.id}`)}>
                <CardContent className="pt-5 pb-4">
                  <div className="flex items-center justify-between">
                    <div className="flex-1 min-w-0">
                      <h3 className="font-display font-bold text-foreground">{a.title}</h3>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <Badge variant={statusVariant(a.status)}>{statusLabel[a.status] || a.status}</Badge>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-medium">
                          {taskTypeLabel[a.task_type] || a.task_type}
                        </span>
                        <span className="text-xs text-muted-foreground">{new Date(a.created_at).toLocaleDateString('ru')}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                      {a.status === 'draft' && (
                        <Button variant="outline" size="sm" onClick={() => { setPublishDialog(a.id); setSelectedClass(''); }}>
                          <Send className="w-4 h-4 mr-1" /> Назначить
                        </Button>
                      )}
                      {a.status === 'published' && (
                        <Button variant="outline" size="sm" onClick={() => navigate(`/results/${a.id}`)}>
                          <BarChart3 className="w-4 h-4 mr-1" /> Результаты
                        </Button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="w-8 h-8">
                            <MoreVertical className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => navigate(`/edit/${a.id}`)}>
                            <Pencil className="w-4 h-4 mr-2" /> Редактировать
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleDuplicate(a)}>
                            <Copy className="w-4 h-4 mr-2" /> Дублировать
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => setDeleteDialog(a.id)} className="text-destructive focus:text-destructive">
                            <Trash2 className="w-4 h-4 mr-2" /> Удалить
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Publish dialog */}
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

        {/* Delete confirmation dialog */}
        <Dialog open={!!deleteDialog} onOpenChange={(v) => !v && setDeleteDialog(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="font-display">Удалить задание?</DialogTitle>
            </DialogHeader>
            <p className="text-muted-foreground text-sm mt-2">Задание, все пропуски и результаты будут удалены безвозвратно.</p>
            <div className="flex gap-3 mt-4">
              <Button variant="outline" className="flex-1" onClick={() => setDeleteDialog(null)}>Отмена</Button>
              <Button variant="destructive" className="flex-1" onClick={handleDelete} disabled={deleting}>
                {deleting ? 'Удаление...' : 'Удалить'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}
