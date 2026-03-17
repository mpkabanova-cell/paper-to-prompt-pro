import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BookOpen, GraduationCap, Sparkles } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

type AppRole = 'teacher' | 'student';

export default function AuthPage() {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [selectedRole, setSelectedRole] = useState<AppRole>('teacher');
  const [isLoading, setIsLoading] = useState(false);
  const { signIn, signUp } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await signIn(email, password);
      navigate('/');
    } catch (err: any) {
      toast({ title: 'Ошибка входа', description: err.message, variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await signUp(email, password, fullName, selectedRole);
      toast({ title: 'Регистрация успешна!', description: 'Проверьте почту для подтверждения.' });
    } catch (err: any) {
      toast({ title: 'Ошибка регистрации', description: err.message, variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 safe-bottom">
      {/* Decorative background blobs */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-32 -right-32 w-64 h-64 rounded-full bg-primary/5 blur-3xl" />
        <div className="absolute -bottom-32 -left-32 w-64 h-64 rounded-full bg-accent/5 blur-3xl" />
      </div>

      <div className="w-full max-w-md animate-fade-in relative z-10">
        <div className="text-center mb-6 sm:mb-8">
          <div className="inline-flex items-center gap-2 mb-3 sm:mb-4">
            <div className="w-14 h-14 rounded-2xl gradient-hero flex items-center justify-center shadow-elevated">
              <Sparkles className="w-7 h-7 text-primary-foreground" />
            </div>
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-foreground tracking-tight">EngTask</h1>
          <p className="text-muted-foreground mt-1.5 text-sm">Конструктор интерактивных заданий</p>
        </div>

        <Card className="shadow-elevated border-0">
          <CardContent className="pt-6 pb-6 px-5 sm:px-6">
            <Tabs value={tab} onValueChange={(v) => setTab(v as 'login' | 'register')}>
              <TabsList className="grid w-full grid-cols-2 mb-6">
                <TabsTrigger value="login" className="font-display font-bold">Вход</TabsTrigger>
                <TabsTrigger value="register" className="font-display font-bold">Регистрация</TabsTrigger>
              </TabsList>

              <TabsContent value="login" className="mt-0">
                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="login-email" className="font-display font-semibold text-sm">Email</Label>
                    <Input id="login-email" type="email" placeholder="teacher@school.ru" value={email} onChange={(e) => setEmail(e.target.value)} required className="h-11" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="login-password" className="font-display font-semibold text-sm">Пароль</Label>
                    <Input id="login-password" type="password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required className="h-11" />
                  </div>
                  <Button type="submit" variant="hero" size="lg" className="w-full h-12" disabled={isLoading}>
                    {isLoading ? 'Вход...' : 'Войти'}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="register" className="mt-0">
                <form onSubmit={handleRegister} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="reg-name" className="font-display font-semibold text-sm">Имя</Label>
                    <Input id="reg-name" placeholder="Иванова Мария" value={fullName} onChange={(e) => setFullName(e.target.value)} required className="h-11" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reg-email" className="font-display font-semibold text-sm">Email</Label>
                    <Input id="reg-email" type="email" placeholder="teacher@school.ru" value={email} onChange={(e) => setEmail(e.target.value)} required className="h-11" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reg-password" className="font-display font-semibold text-sm">Пароль</Label>
                    <Input id="reg-password" type="password" placeholder="Минимум 6 символов" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} className="h-11" />
                  </div>
                  <div className="space-y-2">
                    <Label className="font-display font-semibold text-sm">Я —</Label>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedRole('teacher')}
                        className={`flex flex-col items-center gap-2 p-4 rounded-2xl border-2 transition-all duration-200 ${
                          selectedRole === 'teacher'
                            ? 'border-primary bg-primary/5 shadow-card'
                            : 'border-border hover:border-primary/30'
                        }`}
                      >
                        <BookOpen className={`w-6 h-6 ${selectedRole === 'teacher' ? 'text-primary' : 'text-muted-foreground'}`} />
                        <span className={`text-sm font-display font-bold ${selectedRole === 'teacher' ? 'text-primary' : 'text-muted-foreground'}`}>Учитель</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedRole('student')}
                        className={`flex flex-col items-center gap-2 p-4 rounded-2xl border-2 transition-all duration-200 ${
                          selectedRole === 'student'
                            ? 'border-primary bg-primary/5 shadow-card'
                            : 'border-border hover:border-primary/30'
                        }`}
                      >
                        <GraduationCap className={`w-6 h-6 ${selectedRole === 'student' ? 'text-primary' : 'text-muted-foreground'}`} />
                        <span className={`text-sm font-display font-bold ${selectedRole === 'student' ? 'text-primary' : 'text-muted-foreground'}`}>Ученик</span>
                      </button>
                    </div>
                  </div>
                  <Button type="submit" variant="hero" size="lg" className="w-full h-12" disabled={isLoading}>
                    {isLoading ? 'Регистрация...' : 'Зарегистрироваться'}
                  </Button>
                </form>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
