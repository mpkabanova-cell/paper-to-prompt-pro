import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Users, Copy, Link2, UserPlus } from 'lucide-react';
import { ru } from '@/lib/pluralize';

interface StudentItem {
  studentId: string;
  name: string;
  source: 'class' | 'direct';
  className?: string;
  joinedAt: string;
}

export default function StudentsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteCode, setInviteCode] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    loadStudents();
    loadInviteCode();
  }, [user]);

  const loadInviteCode = async () => {
    if (!user) return;
    const { data } = await supabase
      .from('profiles')
      .select('teacher_invite_code')
      .eq('user_id', user.id)
      .single();

    if (data?.teacher_invite_code) {
      setInviteCode(data.teacher_invite_code);
    } else {
      // Generate invite code
      const code = Math.random().toString(36).substring(2, 10);
      await supabase.from('profiles').update({ teacher_invite_code: code } as any).eq('user_id', user.id);
      setInviteCode(code);
    }
  };

  const loadStudents = async () => {
    if (!user) return;

    // Get students from classes
    const { data: classes } = await supabase.from('classes').select('id, title').eq('teacher_id', user.id);
    const classIds = classes?.map(c => c.id) || [];
    const classMap: Record<string, string> = {};
    classes?.forEach(c => { classMap[c.id] = c.title; });

    let classStudents: StudentItem[] = [];
    if (classIds.length > 0) {
      const { data: cs } = await supabase.from('class_students').select('student_id, class_id, joined_at').in('class_id', classIds);
      if (cs) {
        const studentIds = [...new Set(cs.map(s => s.student_id))];
        const { data: profiles } = await supabase.from('profiles').select('user_id, full_name').in('user_id', studentIds.length > 0 ? studentIds : ['none']);
        const nameMap: Record<string, string> = {};
        profiles?.forEach(p => { nameMap[p.user_id] = p.full_name; });

        classStudents = cs.map(s => ({
          studentId: s.student_id,
          name: nameMap[s.student_id] || 'Ученик',
          source: 'class' as const,
          className: classMap[s.class_id],
          joinedAt: s.joined_at,
        }));
      }
    }

    // Get direct students
    const { data: direct } = await supabase.from('teacher_students' as any).select('student_id, created_at').eq('teacher_id', user.id);
    let directStudents: StudentItem[] = [];
    if (direct && direct.length > 0) {
      const directIds = direct.map((d: any) => d.student_id);
      const { data: profiles } = await supabase.from('profiles').select('user_id, full_name').in('user_id', directIds);
      const nameMap: Record<string, string> = {};
      profiles?.forEach(p => { nameMap[p.user_id] = p.full_name; });

      directStudents = direct.map((d: any) => ({
        studentId: d.student_id,
        name: nameMap[d.student_id] || 'Ученик',
        source: 'direct' as const,
        joinedAt: d.created_at,
      }));
    }

    // Deduplicate by studentId
    const allMap: Record<string, StudentItem> = {};
    [...classStudents, ...directStudents].forEach(s => {
      if (!allMap[s.studentId]) allMap[s.studentId] = s;
      else if (s.source === 'class' && !allMap[s.studentId].className) allMap[s.studentId].className = s.className;
    });

    setStudents(Object.values(allMap).sort((a, b) => a.name.localeCompare(b.name)));
    setLoading(false);
  };

  const copyInviteLink = () => {
    if (!inviteCode) return;
    const link = `${window.location.origin}/join-teacher/${inviteCode}`;
    navigator.clipboard.writeText(link);
    toast({ title: 'Ссылка скопирована!' });
  };

  return (
    <div className="min-h-screen bg-background safe-bottom">
      <header className="border-b border-border/50 bg-card/80 backdrop-blur-xl sticky top-0 z-20">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}><ArrowLeft className="w-4 h-4" /></Button>
          <h1 className="text-lg sm:text-xl font-display font-extrabold text-foreground">Мои ученики</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 sm:py-8 max-w-3xl">
        {/* Invite link */}
        <Card className="shadow-card border-0 mb-6">
          <CardContent className="pt-5 pb-4">
            <div className="flex items-center gap-2 mb-2">
              <Link2 className="w-4 h-4 text-primary" />
              <span className="font-display font-bold text-foreground text-sm">Ссылка-приглашение для учеников</span>
            </div>
            <p className="text-xs text-muted-foreground mb-3">Ученик перейдёт по ссылке и привяжется к вам напрямую (без класса)</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs bg-muted px-3 py-2 rounded-lg font-mono text-foreground truncate">
                {inviteCode ? `${window.location.origin}/join-teacher/${inviteCode}` : '...'}
              </code>
              <Button variant="outline" size="sm" onClick={copyInviteLink}>
                <Copy className="w-3.5 h-3.5 mr-1" /> Копировать
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Students list */}
        <h3 className="text-base font-display font-bold text-foreground mb-3">
          Все ученики ({students.length === 0 ? '0' : ru.student(students.length).replace(/^\d+\s/, '') + ' — ' + students.length})
        </h3>

        {loading ? (
          <div className="flex justify-center py-12"><div className="w-8 h-8 rounded-xl gradient-primary animate-bounce" /></div>
        ) : students.length === 0 ? (
          <Card className="shadow-card border-0">
            <CardContent className="py-10 text-center">
              <div className="w-14 h-14 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-3">
                <Users className="w-7 h-7 text-muted-foreground" />
              </div>
              <p className="text-muted-foreground font-display font-semibold">Пока нет учеников</p>
              <p className="text-xs text-muted-foreground mt-1">Поделитесь ссылкой-приглашением выше</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {students.map(s => (
              <Card key={s.studentId} className="shadow-card border-0">
                <CardContent className="py-3 px-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-display font-bold text-foreground text-sm">{s.name}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        {s.className && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">{s.className}</span>
                        )}
                        {s.source === 'direct' && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-accent/10 text-accent font-semibold">Прямая связь</span>
                        )}
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground">{new Date(s.joinedAt).toLocaleDateString('ru')}</span>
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
