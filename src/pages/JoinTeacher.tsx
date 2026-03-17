import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { useNavigate, useParams } from 'react-router-dom';
import { UserPlus, Loader2, CheckCircle2 } from 'lucide-react';

export default function JoinTeacher() {
  const { user } = useAuth();
  const { inviteCode } = useParams();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [teacherName, setTeacherName] = useState<string | null>(null);
  const [teacherId, setTeacherId] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!inviteCode) { setError('Неверная ссылка'); setLoading(false); return; }
    findTeacher();
  }, [inviteCode, user]);

  const findTeacher = async () => {
    const { data } = await supabase
      .from('profiles')
      .select('user_id, full_name')
      .eq('teacher_invite_code', inviteCode)
      .maybeSingle();

    if (!data) {
      setError('Учитель не найден. Проверьте ссылку.');
      setLoading(false);
      return;
    }

    setTeacherName(data.full_name);
    setTeacherId(data.user_id);

    // Check if already linked
    if (user) {
      const { data: existing } = await supabase
        .from('teacher_students' as any)
        .select('id')
        .eq('teacher_id', data.user_id)
        .eq('student_id', user.id)
        .maybeSingle();

      if (existing) setJoined(true);
    }

    setLoading(false);
  };

  const handleJoin = async () => {
    if (!user || !teacherId) return;
    setJoining(true);

    const { error: err } = await supabase.from('teacher_students' as any).insert({
      teacher_id: teacherId,
      student_id: user.id,
    });

    if (err) {
      if (err.code === '23505') {
        toast({ title: 'Вы уже привязаны к этому учителю' });
        setJoined(true);
      } else {
        toast({ title: 'Ошибка', description: err.message, variant: 'destructive' });
      }
    } else {
      toast({ title: `Вы привязались к учителю ${teacherName}! 🎉` });
      setJoined(true);
    }
    setJoining(false);
  };

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-background"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="shadow-card border-0 w-full max-w-md">
        <CardContent className="pt-8 pb-6">
          <div className="text-center">
            <div className={`w-16 h-16 rounded-2xl ${error ? 'bg-destructive/10' : joined ? 'bg-success/10' : 'gradient-primary'} flex items-center justify-center mx-auto mb-4`}>
              {joined ? <CheckCircle2 className="w-8 h-8 text-success" /> : <UserPlus className="w-8 h-8 text-primary-foreground" />}
            </div>

            {error ? (
              <>
                <h2 className="text-xl font-display font-bold text-foreground mb-2">Ошибка</h2>
                <p className="text-muted-foreground mb-6">{error}</p>
              </>
            ) : joined ? (
              <>
                <h2 className="text-xl font-display font-bold text-foreground mb-2">Готово!</h2>
                <p className="text-muted-foreground mb-6">Вы привязаны к учителю <strong>{teacherName}</strong></p>
              </>
            ) : (
              <>
                <h2 className="text-xl font-display font-bold text-foreground mb-2">Присоединиться к учителю</h2>
                <p className="text-muted-foreground mb-6">
                  <strong>{teacherName}</strong> приглашает вас
                </p>
              </>
            )}

            {!user && !error && (
              <Button variant="hero" className="w-full" onClick={() => navigate(`/auth?redirect=/join-teacher/${inviteCode}`)}>
                Войти и присоединиться
              </Button>
            )}

            {user && !joined && !error && (
              <Button variant="hero" className="w-full" onClick={handleJoin} disabled={joining}>
                {joining ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <UserPlus className="w-4 h-4 mr-2" />}
                Присоединиться
              </Button>
            )}

            {(joined || error) && (
              <Button variant="outline" className="w-full mt-3" onClick={() => navigate('/')}>
                На главную
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
