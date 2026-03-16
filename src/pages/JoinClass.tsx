import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, UserPlus } from 'lucide-react';

export default function JoinClass() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);

  const handleJoin = async () => {
    if (!user || !code.trim()) return;
    setJoining(true);

    // Find class by invite code
    const { data: classData, error: findError } = await supabase
      .from('classes')
      .select('id, title')
      .eq('invite_code', code.trim())
      .maybeSingle();

    if (!classData) {
      toast({ title: 'Класс не найден', description: 'Проверьте код приглашения', variant: 'destructive' });
      setJoining(false);
      return;
    }

    // Check if already joined
    const { data: existing } = await supabase
      .from('class_students')
      .select('id')
      .eq('class_id', classData.id)
      .eq('student_id', user.id)
      .maybeSingle();

    if (existing) {
      toast({ title: 'Вы уже в этом классе', variant: 'destructive' });
      setJoining(false);
      return;
    }

    const { error } = await supabase.from('class_students').insert({
      class_id: classData.id,
      student_id: user.id,
    });

    if (error) {
      toast({ title: 'Ошибка', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: `Вы присоединились к классу "${classData.title}"! 🎉` });
      navigate('/');
    }
    setJoining(false);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <h1 className="text-xl font-display font-bold text-foreground">Присоединиться к классу</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-md">
        <Card className="shadow-card border-0">
          <CardContent className="pt-6">
            <div className="text-center mb-6">
              <div className="w-16 h-16 rounded-2xl gradient-primary flex items-center justify-center mx-auto mb-4">
                <UserPlus className="w-8 h-8 text-primary-foreground" />
              </div>
              <p className="text-muted-foreground">Введите код, который дал вам учитель</p>
            </div>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Код класса</Label>
                <Input
                  placeholder="abc12345"
                  value={code}
                  onChange={e => setCode(e.target.value)}
                  className="text-center text-lg font-mono tracking-widest"
                />
              </div>
              <Button variant="hero" className="w-full" onClick={handleJoin} disabled={joining || !code.trim()}>
                {joining ? 'Присоединение...' : 'Присоединиться'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
