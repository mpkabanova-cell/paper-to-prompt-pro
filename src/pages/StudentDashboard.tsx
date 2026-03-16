import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { BookOpen, LogOut, Clock, CheckCircle2, AlertCircle } from 'lucide-react';

export default function StudentDashboard() {
  const { user, signOut } = useAuth();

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
          <Button variant="ghost" size="icon" onClick={signOut}>
            <LogOut className="w-4 h-4" />
          </Button>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-3xl">
        <div className="mb-8 animate-fade-in">
          <h2 className="text-2xl font-display font-bold text-foreground">Мои задания 📚</h2>
          <p className="text-muted-foreground mt-1">Выполняйте задания от учителя</p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4 mb-8">
          <Card className="shadow-card border-0">
            <CardContent className="pt-5 pb-4 text-center">
              <Clock className="w-5 h-5 text-warning mx-auto mb-1" />
              <p className="text-xl font-display font-bold text-foreground">0</p>
              <p className="text-xs text-muted-foreground">Ожидают</p>
            </CardContent>
          </Card>
          <Card className="shadow-card border-0">
            <CardContent className="pt-5 pb-4 text-center">
              <AlertCircle className="w-5 h-5 text-info mx-auto mb-1" />
              <p className="text-xl font-display font-bold text-foreground">0</p>
              <p className="text-xs text-muted-foreground">В процессе</p>
            </CardContent>
          </Card>
          <Card className="shadow-card border-0">
            <CardContent className="pt-5 pb-4 text-center">
              <CheckCircle2 className="w-5 h-5 text-success mx-auto mb-1" />
              <p className="text-xl font-display font-bold text-foreground">0</p>
              <p className="text-xs text-muted-foreground">Выполнено</p>
            </CardContent>
          </Card>
        </div>

        {/* Task list */}
        <section>
          <h3 className="text-lg font-display font-semibold text-foreground mb-4">Назначенные задания</h3>
          <Card className="shadow-card border-0">
            <CardContent className="py-12 text-center">
              <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-4">
                <BookOpen className="w-8 h-8 text-muted-foreground" />
              </div>
              <p className="text-muted-foreground font-display">Нет назначенных заданий</p>
              <p className="text-sm text-muted-foreground mt-1">Когда учитель назначит задание, оно появится здесь</p>
            </CardContent>
          </Card>
        </section>
      </main>
    </div>
  );
}
