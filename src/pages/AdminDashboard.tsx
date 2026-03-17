import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { LogOut, Shield, Users, FileText, BarChart3, DollarSign, Loader2, Activity, Calendar } from 'lucide-react';
import { ru } from '@/lib/pluralize';

const USD_TO_RUB = 92;

interface Overview {
  totalTeachers: number;
  totalStudents: number;
  totalAssignments: number;
  totalClasses: number;
  totalAttempts: number;
  totalPublications: number;
  totalAiRequests: number;
  totalAiCostUsd: number;
}

export default function AdminDashboard() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [aiByDay, setAiByDay] = useState<[string, { count: number; cost_usd: number }][]>([]);
  const [aiByUser, setAiByUser] = useState<[string, { count: number; cost_usd: number; name?: string }][]>([]);
  const [aiByAction, setAiByAction] = useState<[string, { count: number; cost_usd: number }][]>([]);
  const [recentUsers, setRecentUsers] = useState<any[]>([]);
  const [recentAssignments, setRecentAssignments] = useState<any[]>([]);
  const [tab, setTab] = useState<'overview' | 'ai' | 'users' | 'assignments'>('overview');

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    setLoading(true);
    try {
      const { data, error: err } = await supabase.functions.invoke('admin-stats');
      if (err) throw err;
      if (data?.error) throw new Error(data.error);
      setOverview(data.overview);
      setAiByDay(data.aiByDay || []);
      setAiByUser(data.aiByUser || []);
      setAiByAction(data.aiByAction || []);
      setRecentUsers(data.recentUsers || []);
      setRecentAssignments(data.recentAssignments || []);
    } catch (e: any) {
      setError(e.message);
    }
    setLoading(false);
  };

  const fmtUsd = (v: number) => `$${v.toFixed(4)}`;
  const fmtRub = (v: number) => `${(v * USD_TO_RUB).toFixed(2)} ₽`;

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-background"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;

  return (
    <div className="min-h-screen bg-background safe-bottom">
      <header className="border-b border-border/50 bg-card/80 backdrop-blur-xl sticky top-0 z-20 safe-top">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-destructive flex items-center justify-center shadow-sm">
              <Shield className="w-4.5 h-4.5 text-destructive-foreground" />
            </div>
            <h1 className="text-lg sm:text-xl font-display font-extrabold text-foreground tracking-tight">Админ-панель</h1>
          </div>
          <Button variant="ghost" size="icon" onClick={signOut}><LogOut className="w-4 h-4" /></Button>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-5xl">
        {error && (
          <Card className="shadow-card border-destructive mb-4">
            <CardContent className="py-4 text-destructive text-sm">{error}</CardContent>
          </Card>
        )}

        {/* Tabs */}
        <div className="flex gap-2 mb-6 overflow-x-auto scrollbar-hide -mx-4 px-4">
          {[
            { id: 'overview' as const, label: 'Обзор', icon: BarChart3 },
            { id: 'ai' as const, label: 'ИИ и траты', icon: DollarSign },
            { id: 'users' as const, label: 'Пользователи', icon: Users },
            { id: 'assignments' as const, label: 'Задания', icon: FileText },
          ].map(t => (
            <Button key={t.id} variant={tab === t.id ? 'default' : 'outline'} size="sm" className="shrink-0 rounded-full"
              onClick={() => setTab(t.id)}>
              <t.icon className="w-3.5 h-3.5 mr-1.5" /> {t.label}
            </Button>
          ))}
        </div>

        {tab === 'overview' && overview && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: ru.teacher(overview.totalTeachers).replace(/^\d+\s/, ''), value: overview.totalTeachers, color: 'gradient-primary' },
                { label: ru.student(overview.totalStudents).replace(/^\d+\s/, ''), value: overview.totalStudents, color: 'gradient-accent' },
                { label: ru.assignment(overview.totalAssignments).replace(/^\d+\s/, ''), value: overview.totalAssignments, color: 'gradient-warm' },
                { label: ru.class(overview.totalClasses).replace(/^\d+\s/, ''), value: overview.totalClasses, color: 'gradient-hero' },
                { label: ru.publication(overview.totalPublications).replace(/^\d+\s/, ''), value: overview.totalPublications, color: 'gradient-primary' },
                { label: ru.attempt(overview.totalAttempts).replace(/^\d+\s/, ''), value: overview.totalAttempts, color: 'gradient-accent' },
                { label: ru.request(overview.totalAiRequests).replace(/^\d+\s/, ''), value: overview.totalAiRequests, color: 'gradient-warm' },
                { label: 'Расходы ИИ', value: fmtUsd(overview.totalAiCostUsd), color: 'gradient-hero', sub: fmtRub(overview.totalAiCostUsd) },
              ].map((s, i) => (
                <Card key={i} className="shadow-card border-0 overflow-hidden">
                  <div className={`h-1 ${s.color}`} />
                  <CardContent className="pt-4 pb-3">
                    <p className="text-2xl font-display font-extrabold text-foreground">{s.value}</p>
                    <p className="text-xs text-muted-foreground">{s.label}</p>
                    {s.sub && <p className="text-[10px] text-muted-foreground">{s.sub}</p>}
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}

        {tab === 'ai' && (
          <div className="space-y-6">
            {/* By action */}
            <section>
              <h3 className="text-base font-display font-bold text-foreground mb-3">По действиям</h3>
              {aiByAction.length === 0 ? (
                <p className="text-sm text-muted-foreground">Нет данных об использовании ИИ</p>
              ) : (
                <div className="space-y-2">
                  {aiByAction.map(([action, data]) => (
                    <Card key={action} className="shadow-card border-0">
                      <CardContent className="py-3 px-4 flex items-center justify-between">
                        <div>
                          <p className="font-display font-bold text-foreground text-sm">{action}</p>
                          <p className="text-xs text-muted-foreground">{ru.request(data.count)}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-display font-bold text-foreground text-sm">{fmtUsd(data.cost_usd)}</p>
                          <p className="text-xs text-muted-foreground">{fmtRub(data.cost_usd)}</p>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </section>

            {/* By day */}
            <section>
              <h3 className="text-base font-display font-bold text-foreground mb-3">
                <Calendar className="w-4 h-4 inline mr-1" /> По дням
              </h3>
              {aiByDay.length === 0 ? (
                <p className="text-sm text-muted-foreground">Нет данных</p>
              ) : (
                <div className="space-y-2">
                  {aiByDay.slice(0, 14).map(([day, data]) => (
                    <Card key={day} className="shadow-card border-0">
                      <CardContent className="py-3 px-4 flex items-center justify-between">
                        <div>
                          <p className="font-display font-bold text-foreground text-sm">{new Date(day).toLocaleDateString('ru')}</p>
                          <p className="text-xs text-muted-foreground">{ru.request(data.count)}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-display font-bold text-foreground text-sm">{fmtUsd(data.cost_usd)}</p>
                          <p className="text-xs text-muted-foreground">{fmtRub(data.cost_usd)}</p>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </section>

            {/* By user */}
            <section>
              <h3 className="text-base font-display font-bold text-foreground mb-3">По пользователям</h3>
              {aiByUser.length === 0 ? (
                <p className="text-sm text-muted-foreground">Нет данных</p>
              ) : (
                <div className="space-y-2">
                  {aiByUser.map(([uid, data]) => (
                    <Card key={uid} className="shadow-card border-0">
                      <CardContent className="py-3 px-4 flex items-center justify-between">
                        <div>
                          <p className="font-display font-bold text-foreground text-sm">{data.name || uid.substring(0, 8)}</p>
                          <p className="text-xs text-muted-foreground">{ru.request(data.count)}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-display font-bold text-foreground text-sm">{fmtUsd(data.cost_usd)}</p>
                          <p className="text-xs text-muted-foreground">{fmtRub(data.cost_usd)}</p>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === 'users' && (
          <div className="space-y-3">
            <h3 className="text-base font-display font-bold text-foreground mb-3">Последние пользователи</h3>
            {recentUsers.map((u: any) => (
              <Card key={u.user_id} className="shadow-card border-0">
                <CardContent className="py-3 px-4 flex items-center justify-between">
                  <div>
                    <p className="font-display font-bold text-foreground text-sm">{u.full_name || 'Без имени'}</p>
                    <p className="text-xs text-muted-foreground">{u.user_id.substring(0, 8)}...</p>
                  </div>
                  <span className="text-xs text-muted-foreground">{new Date(u.created_at).toLocaleDateString('ru')}</span>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {tab === 'assignments' && (
          <div className="space-y-3">
            <h3 className="text-base font-display font-bold text-foreground mb-3">Последние задания</h3>
            {recentAssignments.map((a: any) => (
              <Card key={a.id} className="shadow-card border-0">
                <CardContent className="py-3 px-4 flex items-center justify-between">
                  <div>
                    <p className="font-display font-bold text-foreground text-sm">{a.title}</p>
                    <p className="text-xs text-muted-foreground">{a.task_type} · {a.status}</p>
                  </div>
                  <span className="text-xs text-muted-foreground">{new Date(a.created_at).toLocaleDateString('ru')}</span>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
