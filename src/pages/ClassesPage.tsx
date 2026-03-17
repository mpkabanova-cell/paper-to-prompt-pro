import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Plus, Users, Copy, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface ClassItem {
  id: string;
  title: string;
  invite_code: string;
  created_at: string;
  student_count?: number;
}

export default function ClassesPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [newClassName, setNewClassName] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const fetchClasses = async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('classes')
      .select('*')
      .eq('teacher_id', user.id)
      .order('created_at', { ascending: false });

    if (data) {
      // Get student counts
      const classIds = data.map(c => c.id);
      const { data: students } = await supabase
        .from('class_students')
        .select('class_id')
        .in('class_id', classIds.length > 0 ? classIds : ['none']);

      const countMap: Record<string, number> = {};
      students?.forEach(s => {
        countMap[s.class_id] = (countMap[s.class_id] || 0) + 1;
      });

      setClasses(data.map(c => ({ ...c, student_count: countMap[c.id] || 0 })));
    }
    setLoading(false);
  };

  useEffect(() => { fetchClasses(); }, [user]);

  const handleCreate = async () => {
    if (!user || !newClassName.trim()) return;
    setCreating(true);
    const { error } = await supabase.from('classes').insert({
      teacher_id: user.id,
      title: newClassName.trim(),
    });
    if (error) {
      toast({ title: 'Ошибка', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Класс создан!' });
      setNewClassName('');
      setDialogOpen(false);
      fetchClasses();
    }
    setCreating(false);
  };

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    toast({ title: 'Код скопирован!' });
  };

  return (
    <div className="min-h-screen bg-background safe-bottom">
      <header className="border-b border-border/50 bg-card/80 backdrop-blur-xl sticky top-0 z-20">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <h1 className="text-lg sm:text-xl font-display font-extrabold text-foreground">Мои классы</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 sm:py-8 max-w-3xl">
        <div className="flex justify-between items-center mb-6">
          <p className="text-muted-foreground">Управляйте классами и учениками</p>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button variant="hero"><Plus className="w-4 h-4 mr-2" /> Новый класс</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle className="font-display">Создать класс</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 mt-4">
                <div className="space-y-2">
                  <Label>Название класса</Label>
                  <Input placeholder="5А класс" value={newClassName} onChange={e => setNewClassName(e.target.value)} />
                </div>
                <Button variant="hero" className="w-full" onClick={handleCreate} disabled={creating || !newClassName.trim()}>
                  {creating ? 'Создание...' : 'Создать'}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 rounded-xl gradient-primary animate-bounce" />
          </div>
        ) : classes.length === 0 ? (
          <Card className="shadow-card border-0">
            <CardContent className="py-12 text-center">
              <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-4">
                <Users className="w-8 h-8 text-muted-foreground" />
              </div>
              <p className="text-muted-foreground font-display">Нет классов</p>
              <p className="text-sm text-muted-foreground mt-1">Создайте первый класс для назначения заданий</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {classes.map(c => (
              <Card key={c.id} className="shadow-card border-0">
                <CardContent className="pt-5 pb-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-display font-bold text-foreground">{c.title}</h3>
                      <p className="text-sm text-muted-foreground mt-1">
                        <Users className="w-3.5 h-3.5 inline mr-1" />{c.student_count} учеников
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="text-sm bg-muted px-3 py-1.5 rounded-lg font-mono text-foreground">{c.invite_code}</code>
                      <Button variant="ghost" size="icon" onClick={() => copyCode(c.invite_code)}>
                        <Copy className="w-4 h-4" />
                      </Button>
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
