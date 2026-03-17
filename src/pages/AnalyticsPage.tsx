import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, BarChart3, TrendingUp, Users, AlertTriangle,
  CheckCircle2, XCircle, Target, Award, BookOpen, Eye, ChevronDown, ChevronUp, Loader2
} from 'lucide-react';

interface ClassStat {
  classId: string;
  className: string;
  studentCount: number;
  avgScore: number;
  completionRate: number;
  totalAssignments: number;
  completedAttempts: number;
  totalPossibleAttempts: number;
}

interface WeakSpot {
  gapText: string;
  assignmentTitle: string;
  errorRate: number;
  totalAttempts: number;
  incorrectCount: number;
}

interface StudentPerformance {
  studentId: string;
  name: string;
  avgScore: number;
  completed: number;
  total: number;
}

interface StudentAnswer {
  gap_id: string;
  student_answer: string | null;
  is_correct: boolean | null;
  gap_correct: string;
  gap_placeholder: string | null;
  gap_order: number;
}

interface AttemptDetail {
  attemptId: string;
  assignmentTitle: string;
  score: number | null;
  maxScore: number | null;
  attemptNumber: number;
  submittedAt: string | null;
  answers: StudentAnswer[];
}

export default function AnalyticsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [classStats, setClassStats] = useState<ClassStat[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [weakSpots, setWeakSpots] = useState<WeakSpot[]>([]);
  const [students, setStudents] = useState<StudentPerformance[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedStudent, setExpandedStudent] = useState<string | null>(null);
  const [studentAttempts, setStudentAttempts] = useState<Record<string, AttemptDetail[]>>({});
  const [loadingStudent, setLoadingStudent] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    loadAnalytics();
  }, [user]);

  useEffect(() => {
    if (!user) return;
    loadClassDetails(selectedClass);
  }, [selectedClass, user]);

  const loadAnalytics = async () => {
    if (!user) return;

    // Get teacher's classes
    const { data: classes } = await supabase
      .from('classes').select('id, title').eq('teacher_id', user.id);
    if (!classes || classes.length === 0) { setLoading(false); return; }

    const classIds = classes.map(c => c.id);

    // Get students per class
    const { data: classStudents } = await supabase
      .from('class_students').select('class_id, student_id').in('class_id', classIds);

    // Get publications
    const { data: pubs } = await supabase
      .from('task_publications').select('id, class_id, assignment_id').eq('teacher_id', user.id);

    if (!pubs || pubs.length === 0) {
      setClassStats(classes.map(c => ({
        classId: c.id, className: c.title, studentCount: classStudents?.filter(s => s.class_id === c.id).length || 0,
        avgScore: 0, completionRate: 0, totalAssignments: 0, completedAttempts: 0, totalPossibleAttempts: 0,
      })));
      setLoading(false);
      return;
    }

    const pubIds = pubs.map(p => p.id);

    // Get all attempts
    const { data: attempts } = await supabase
      .from('student_attempts').select('*')
      .in('publication_id', pubIds)
      .in('status', ['submitted', 'graded']);

    const stats: ClassStat[] = classes.map(c => {
      const classPubs = pubs.filter(p => p.class_id === c.id);
      const classPubIds = classPubs.map(p => p.id);
      const classAttempts = attempts?.filter(a => classPubIds.includes(a.publication_id)) || [];
      const studentsInClass = classStudents?.filter(s => s.class_id === c.id) || [];
      const studentCount = studentsInClass.length;
      const totalPossible = studentCount * classPubs.length;
      const uniqueCompletions = new Set(classAttempts.map(a => `${a.student_id}_${a.publication_id}`)).size;

      let avgScore = 0;
      if (classAttempts.length > 0) {
        const scores = classAttempts.filter(a => a.max_score && a.max_score > 0)
          .map(a => ((a.score || 0) / (a.max_score || 1)) * 100);
        avgScore = scores.length > 0 ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length) : 0;
      }

      return {
        classId: c.id, className: c.title, studentCount,
        avgScore, completionRate: totalPossible > 0 ? Math.round((uniqueCompletions / totalPossible) * 100) : 0,
        totalAssignments: classPubs.length, completedAttempts: uniqueCompletions, totalPossibleAttempts: totalPossible,
      };
    });

    setClassStats(stats);
    setLoading(false);
  };

  const loadClassDetails = async (classId: string) => {
    if (!user) return;

    // Get publications
    const pubQuery = supabase.from('task_publications').select('id, class_id, assignment_id').eq('teacher_id', user.id);
    if (classId !== 'all') pubQuery.eq('class_id', classId);
    const { data: pubs } = await pubQuery;
    if (!pubs || pubs.length === 0) { setWeakSpots([]); setStudents([]); return; }

    const pubIds = pubs.map(p => p.id);
    const assignmentIds = [...new Set(pubs.map(p => p.assignment_id))];

    // Get assignments titles
    const { data: assignments } = await supabase
      .from('assignments').select('id, title').in('id', assignmentIds);
    const titleMap: Record<string, string> = {};
    assignments?.forEach(a => { titleMap[a.id] = a.title; });

    // Get attempts
    const { data: attempts } = await supabase
      .from('student_attempts').select('*').in('publication_id', pubIds).in('status', ['submitted', 'graded']);

    if (!attempts || attempts.length === 0) { setWeakSpots([]); setStudents([]); return; }

    const attemptIds = attempts.map(a => a.id);

    // Get answers for weak spots analysis
    const { data: answers } = await supabase
      .from('student_answers').select('gap_id, is_correct, attempt_id').in('attempt_id', attemptIds);

    // Get gaps info
    const gapIds = [...new Set(answers?.map(a => a.gap_id) || [])];
    const { data: gapsData } = await supabase
      .from('gaps').select('id, correct_answer, placeholder_text, assignment_id')
      .in('id', gapIds.length > 0 ? gapIds : ['none']);

    // Calculate weak spots
    const gapStats: Record<string, { total: number; incorrect: number; text: string; assignmentId: string }> = {};
    answers?.forEach(ans => {
      if (!gapStats[ans.gap_id]) {
        const gap = gapsData?.find(g => g.id === ans.gap_id);
        gapStats[ans.gap_id] = { total: 0, incorrect: 0, text: gap?.correct_answer || gap?.placeholder_text || '?', assignmentId: gap?.assignment_id || '' };
      }
      gapStats[ans.gap_id].total++;
      if (!ans.is_correct) gapStats[ans.gap_id].incorrect++;
    });

    const spots: WeakSpot[] = Object.entries(gapStats)
      .map(([, s]) => ({
        gapText: s.text, assignmentTitle: titleMap[s.assignmentId] || 'Задание',
        errorRate: s.total > 0 ? Math.round((s.incorrect / s.total) * 100) : 0,
        totalAttempts: s.total, incorrectCount: s.incorrect,
      }))
      .filter(s => s.errorRate > 30 && s.totalAttempts >= 2)
      .sort((a, b) => b.errorRate - a.errorRate)
      .slice(0, 10);

    setWeakSpots(spots);

    // Student performance
    const studentIds = [...new Set(attempts.map(a => a.student_id))];
    const { data: profiles } = await supabase
      .from('profiles').select('user_id, full_name').in('user_id', studentIds.length > 0 ? studentIds : ['none']);
    const nameMap: Record<string, string> = {};
    profiles?.forEach(p => { nameMap[p.user_id] = p.full_name; });

    const studentPerf: Record<string, { scores: number[]; completed: number }> = {};
    attempts.forEach(a => {
      if (!studentPerf[a.student_id]) studentPerf[a.student_id] = { scores: [], completed: 0 };
      if (a.max_score && a.max_score > 0) studentPerf[a.student_id].scores.push(((a.score || 0) / a.max_score) * 100);
      studentPerf[a.student_id].completed++;
    });

    const studentList: StudentPerformance[] = Object.entries(studentPerf)
      .map(([id, perf]) => ({
        studentId: id, name: nameMap[id] || 'Ученик',
        avgScore: perf.scores.length > 0 ? Math.round(perf.scores.reduce((a, b) => a + b, 0) / perf.scores.length) : 0,
        completed: perf.completed, total: pubs.length,
      }))
      .sort((a, b) => b.avgScore - a.avgScore);

    setStudents(studentList);
  };

  const loadStudentAnswers = async (studentId: string) => {
    if (studentAttempts[studentId]) {
      setExpandedStudent(expandedStudent === studentId ? null : studentId);
      return;
    }
    setLoadingStudent(studentId);
    setExpandedStudent(studentId);

    // Get publications
    const pubQuery = supabase.from('task_publications').select('id, assignment_id').eq('teacher_id', user!.id);
    if (selectedClass !== 'all') pubQuery.eq('class_id', selectedClass);
    const { data: pubs } = await pubQuery;
    if (!pubs) { setLoadingStudent(null); return; }

    const pubIds = pubs.map(p => p.id);
    const assignmentIds = [...new Set(pubs.map(p => p.assignment_id))];

    const { data: assignments } = await supabase.from('assignments').select('id, title').in('id', assignmentIds);
    const titleMap: Record<string, string> = {};
    assignments?.forEach(a => { titleMap[a.id] = a.title; });

    const pubAssignMap: Record<string, string> = {};
    pubs.forEach(p => { pubAssignMap[p.id] = p.assignment_id; });

    const { data: attempts } = await supabase.from('student_attempts').select('*')
      .eq('student_id', studentId).in('publication_id', pubIds).in('status', ['submitted', 'graded'])
      .order('submitted_at', { ascending: false });

    if (!attempts || attempts.length === 0) { setStudentAttempts(prev => ({ ...prev, [studentId]: [] })); setLoadingStudent(null); return; }

    const attemptIds = attempts.map(a => a.id);
    const { data: answers } = await supabase.from('student_answers').select('gap_id, student_answer, is_correct, attempt_id').in('attempt_id', attemptIds);

    const gapIds = [...new Set(answers?.map(a => a.gap_id) || [])];
    const { data: gapsData } = await supabase.from('gaps').select('id, correct_answer, placeholder_text, gap_order')
      .in('id', gapIds.length > 0 ? gapIds : ['none']);
    const gapMap: Record<string, { correct: string; placeholder: string | null; order: number }> = {};
    gapsData?.forEach(g => { gapMap[g.id] = { correct: g.correct_answer, placeholder: g.placeholder_text, order: g.gap_order }; });

    const details: AttemptDetail[] = attempts.map(att => {
      const attAnswers = (answers || []).filter(a => a.attempt_id === att.id).map(a => ({
        gap_id: a.gap_id,
        student_answer: a.student_answer,
        is_correct: a.is_correct,
        gap_correct: gapMap[a.gap_id]?.correct || '?',
        gap_placeholder: gapMap[a.gap_id]?.placeholder || null,
        gap_order: gapMap[a.gap_id]?.order || 0,
      })).sort((a, b) => a.gap_order - b.gap_order);

      return {
        attemptId: att.id,
        assignmentTitle: titleMap[pubAssignMap[att.publication_id]] || 'Задание',
        score: att.score,
        maxScore: att.max_score,
        attemptNumber: att.attempt_number,
        submittedAt: att.submitted_at,
        answers: attAnswers,
      };
    });

    setStudentAttempts(prev => ({ ...prev, [studentId]: details }));
    setLoadingStudent(null);
  };

  const overallAvg = classStats.length > 0 ? Math.round(classStats.reduce((s, c) => s + c.avgScore, 0) / classStats.length) : 0;
  const overallCompletion = classStats.length > 0 ? Math.round(classStats.reduce((s, c) => s + c.completionRate, 0) / classStats.length) : 0;
  const totalStudents = classStats.reduce((s, c) => s + c.studentCount, 0);

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-success';
    if (score >= 50) return 'text-warning';
    return 'text-destructive';
  };

  const getScoreBg = (score: number) => {
    if (score >= 80) return 'bg-success/10';
    if (score >= 50) return 'bg-warning/10';
    return 'bg-destructive/10';
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/80 backdrop-blur-lg sticky top-0 z-20">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-primary" />
            <h1 className="text-lg font-display font-bold text-foreground">Аналитика</h1>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-4xl space-y-6">
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="w-10 h-10 rounded-2xl gradient-hero animate-bounce-soft" />
          </div>
        ) : classStats.length === 0 ? (
          <Card className="shadow-card border-0">
            <CardContent className="py-16 text-center">
              <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-4">
                <BarChart3 className="w-8 h-8 text-muted-foreground" />
              </div>
              <p className="text-muted-foreground font-display font-semibold">Нет данных для аналитики</p>
              <p className="text-sm text-muted-foreground mt-1">Создайте класс и назначьте задания</p>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Overview cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Card className="shadow-card border-0 overflow-hidden">
                <div className="h-1 gradient-primary" />
                <CardContent className="pt-4 pb-3">
                  <TrendingUp className="w-5 h-5 text-primary mb-2" />
                  <p className={`text-2xl font-display font-bold ${getScoreColor(overallAvg)}`}>{overallAvg}%</p>
                  <p className="text-xs text-muted-foreground">Средний балл</p>
                </CardContent>
              </Card>
              <Card className="shadow-card border-0 overflow-hidden">
                <div className="h-1 gradient-accent" />
                <CardContent className="pt-4 pb-3">
                  <Target className="w-5 h-5 text-accent mb-2" />
                  <p className="text-2xl font-display font-bold text-foreground">{overallCompletion}%</p>
                  <p className="text-xs text-muted-foreground">Выполнение</p>
                </CardContent>
              </Card>
              <Card className="shadow-card border-0 overflow-hidden">
                <div className="h-1 gradient-warm" />
                <CardContent className="pt-4 pb-3">
                  <Users className="w-5 h-5 text-secondary mb-2" />
                  <p className="text-2xl font-display font-bold text-foreground">{totalStudents}</p>
                  <p className="text-xs text-muted-foreground">Учеников</p>
                </CardContent>
              </Card>
              <Card className="shadow-card border-0 overflow-hidden">
                <div className="h-1 gradient-hero" />
                <CardContent className="pt-4 pb-3">
                  <BookOpen className="w-5 h-5 text-info mb-2" />
                  <p className="text-2xl font-display font-bold text-foreground">{classStats.reduce((s, c) => s + c.totalAssignments, 0)}</p>
                  <p className="text-xs text-muted-foreground">Заданий</p>
                </CardContent>
              </Card>
            </div>

            {/* Class filter */}
            <div className="flex items-center gap-3">
              <Select value={selectedClass} onValueChange={setSelectedClass}>
                <SelectTrigger className="w-full sm:w-64">
                  <SelectValue placeholder="Все классы" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Все классы</SelectItem>
                  {classStats.map(c => (
                    <SelectItem key={c.classId} value={c.classId}>{c.className}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Per-class stats */}
            {selectedClass === 'all' && (
              <section>
                <h3 className="text-base font-display font-bold text-foreground mb-3">По классам</h3>
                <div className="space-y-3">
                  {classStats.map(c => (
                    <Card key={c.classId} className="shadow-card border-0 cursor-pointer hover:shadow-elevated transition-shadow"
                      onClick={() => setSelectedClass(c.classId)}>
                      <CardContent className="pt-4 pb-3">
                        <div className="flex items-center justify-between mb-3">
                          <div>
                            <h4 className="font-display font-bold text-foreground">{c.className}</h4>
                            <p className="text-xs text-muted-foreground">{c.studentCount} уч. · {c.totalAssignments} заданий</p>
                          </div>
                          <div className={`px-3 py-1.5 rounded-xl ${getScoreBg(c.avgScore)}`}>
                            <span className={`font-display font-bold ${getScoreColor(c.avgScore)}`}>{c.avgScore}%</span>
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">Выполнение</span>
                            <span className="font-medium text-foreground">{c.completionRate}%</span>
                          </div>
                          <Progress value={c.completionRate} className="h-1.5" />
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </section>
            )}

            {/* Weak spots */}
            {weakSpots.length > 0 && (
              <section>
                <div className="flex items-center gap-2 mb-3">
                  <AlertTriangle className="w-4 h-4 text-warning" />
                  <h3 className="text-base font-display font-bold text-foreground">Слабые места</h3>
                </div>
                <div className="space-y-2">
                  {weakSpots.map((spot, i) => (
                    <Card key={i} className="shadow-card border-0">
                      <CardContent className="pt-3 pb-3">
                        <div className="flex items-center justify-between">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <code className="px-2 py-0.5 rounded-lg bg-destructive/10 text-destructive text-sm font-bold">
                                {spot.gapText}
                              </code>
                              <span className="text-xs text-muted-foreground truncate">{spot.assignmentTitle}</span>
                            </div>
                          </div>
                          <div className="text-right shrink-0 ml-3">
                            <p className="text-sm font-display font-bold text-destructive">{spot.errorRate}% ошибок</p>
                            <p className="text-[10px] text-muted-foreground">{spot.incorrectCount}/{spot.totalAttempts}</p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </section>
            )}

            {/* Student leaderboard */}
            {students.length > 0 && (
              <section>
                <div className="flex items-center gap-2 mb-3">
                  <Award className="w-4 h-4 text-secondary" />
                  <h3 className="text-base font-display font-bold text-foreground">Рейтинг учеников</h3>
                </div>
                <div className="space-y-2">
                  {students.map((s, i) => {
                    const isExpanded = expandedStudent === s.studentId;
                    const details = studentAttempts[s.studentId];
                    const isLoading = loadingStudent === s.studentId;
                    return (
                    <Card key={s.studentId} className="shadow-card border-0">
                      <CardContent className="pt-3 pb-3">
                        <div className="flex items-center gap-3 cursor-pointer" onClick={() => loadStudentAnswers(s.studentId)}>
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                            i === 0 ? 'gradient-warm text-primary-foreground' : i === 1 ? 'bg-muted-foreground/20 text-foreground' : i === 2 ? 'bg-secondary/20 text-secondary' : 'bg-muted text-muted-foreground'
                          }`}>
                            {i + 1}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-display font-bold text-foreground text-sm truncate">{s.name}</p>
                            <p className="text-[10px] text-muted-foreground">{s.completed} заданий выполнено</p>
                          </div>
                          <div className={`px-2.5 py-1 rounded-lg ${getScoreBg(s.avgScore)}`}>
                            <span className={`text-sm font-display font-bold ${getScoreColor(s.avgScore)}`}>{s.avgScore}%</span>
                          </div>
                          <Button variant="ghost" size="icon" className="w-7 h-7 shrink-0" onClick={(e) => { e.stopPropagation(); loadStudentAnswers(s.studentId); }}>
                            {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </Button>
                        </div>

                        {/* Expanded: student attempts with answers */}
                        {isExpanded && details && (
                          <div className="mt-3 border-t border-border pt-3 space-y-3">
                            {details.length === 0 && <p className="text-xs text-muted-foreground">Нет ответов</p>}
                            {details.map(att => {
                              const pct = att.maxScore ? Math.round(((att.score || 0) / att.maxScore) * 100) : 0;
                              return (
                                <div key={att.attemptId} className="space-y-2">
                                  <div className="flex items-center justify-between">
                                    <div>
                                      <p className="text-xs font-display font-bold text-foreground">{att.assignmentTitle}</p>
                                      <p className="text-[10px] text-muted-foreground">
                                        Попытка {att.attemptNumber} • {att.submittedAt ? new Date(att.submittedAt).toLocaleString('ru') : ''}
                                      </p>
                                    </div>
                                    <Badge variant={pct >= 80 ? 'default' : pct >= 50 ? 'secondary' : 'destructive'} className="text-[10px]">
                                      {att.score}/{att.maxScore} ({pct}%)
                                    </Badge>
                                  </div>
                                  <div className="space-y-1">
                                    {att.answers.map((ans, ai) => (
                                      <div key={ans.gap_id} className={`flex items-start gap-1.5 px-2 py-1 rounded-lg text-xs ${ans.is_correct ? 'bg-success/5' : 'bg-destructive/5'}`}>
                                        <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${ans.is_correct ? 'bg-success text-primary-foreground' : 'bg-destructive text-primary-foreground'}`}>
                                          {ans.is_correct ? <CheckCircle2 className="w-2.5 h-2.5" /> : <XCircle className="w-2.5 h-2.5" />}
                                        </span>
                                        <div className="flex-1 min-w-0">
                                          <div className="flex items-center gap-1.5">
                                            <span className="text-muted-foreground">#{ai + 1}</span>
                                            <span className={`font-semibold ${ans.is_correct ? 'text-success' : 'text-destructive'}`}>
                                              {ans.student_answer || '(пусто)'}
                                            </span>
                                            {!ans.is_correct && (
                                              <span className="text-success font-medium">→ {ans.gap_correct}</span>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                    );
                  })}
                    </Card>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
