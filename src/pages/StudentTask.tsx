import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Progress } from '@/components/ui/progress';
import {
  ArrowLeft, Send, Play, Pause, RotateCcw,
  Headphones, SkipBack, ArrowLeftRight
} from 'lucide-react';

interface GapInfo {
  id: string;
  gap_order: number;
  correct_answer: string;
  accepted_answers: string[] | null;
  hint_text: string | null;
  placeholder_text: string | null;
  check_mode: string | null;
}

export default function StudentTask() {
  const { publicationId } = useParams();
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [assignment, setAssignment] = useState<any>(null);
  const [gaps, setGaps] = useState<GapInfo[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, boolean> | null>(null);
  const [score, setScore] = useState<{ score: number; max: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [attemptId, setAttemptId] = useState<string | null>(null);

  // MC state
  const [mcAnswers, setMcAnswers] = useState<Record<number, string>>({});
  // Matching state
  const [matchAnswers, setMatchAnswers] = useState<Record<string, string>>({});
  // Word order state
  const [wordOrderState, setWordOrderState] = useState<Record<string, string[]>>({});
  // Shuffled data (computed once)
  const [shuffledMatchRight, setShuffledMatchRight] = useState<string[]>([]);
  const [shuffledWords, setShuffledWords] = useState<Record<string, string[]>>({});

  // Audio state
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playsCount, setPlaysCount] = useState(0);

  const taskType = assignment?.task_type || 'fill_gaps';
  const isListening = taskType === 'listening' && assignment?.audio_url;
  const settings = assignment?.settings_json as any;

  useEffect(() => {
    if (!user || !publicationId) return;
    const load = async () => {
      const { data: pub } = await supabase
        .from('task_publications')
        .select('*, assignments(*)')
        .eq('id', publicationId)
        .maybeSingle();

      if (!pub) { setLoading(false); return; }
      const a = pub.assignments as any;
      setAssignment(a);

      const { data: gapsData } = await supabase
        .from('gaps')
        .select('*')
        .eq('assignment_id', a.id)
        .order('gap_order');

      if (gapsData) {
        setGaps(gapsData as GapInfo[]);
        // Prepare shuffled data for matching
        if (a.task_type === 'matching') {
          const rights = gapsData.map(g => g.correct_answer);
          setShuffledMatchRight([...rights].sort(() => Math.random() - 0.5));
        }
        // Prepare shuffled words for word_order
        if (a.task_type === 'word_order') {
          const shuffled: Record<string, string[]> = {};
          gapsData.forEach(g => {
            const words = g.correct_answer.split(/\s+/).filter(Boolean);
            shuffled[g.id] = [...words].sort(() => Math.random() - 0.5);
          });
          setShuffledWords(shuffled);
        }
      }

      const { data: existingAttempt } = await supabase
        .from('student_attempts')
        .select('*')
        .eq('publication_id', publicationId)
        .eq('student_id', user.id)
        .eq('status', 'in_progress')
        .maybeSingle();

      if (existingAttempt) setAttemptId(existingAttempt.id);
      setLoading(false);
    };
    load();
  }, [user, publicationId]);

  // Audio handlers
  const togglePlay = useCallback(() => {
    if (!audioRef.current) return;
    if (isPlaying) audioRef.current.pause();
    else { audioRef.current.play(); if (audioRef.current.currentTime === 0) setPlaysCount(p => p + 1); }
    setIsPlaying(!isPlaying);
  }, [isPlaying]);

  const restartAudio = useCallback(() => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = 0;
    audioRef.current.play();
    setIsPlaying(true);
    setPlaysCount(p => p + 1);
  }, []);

  const rewind5s = useCallback(() => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 5);
  }, []);

  const formatTime = (t: number) => `${Math.floor(t / 60)}:${Math.floor(t % 60).toString().padStart(2, '0')}`;

  const checkAnswer = (gap: GapInfo, answer: string): boolean => {
    const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const correct = normalize(gap.correct_answer);
    const studentAns = normalize(answer);
    if (correct === studentAns) return true;
    const accepted = Array.isArray(gap.accepted_answers) ? gap.accepted_answers : [];
    return accepted.some(a => normalize(String(a)) === studentAns);
  };

  const getFilledCount = () => {
    if (taskType === 'fill_gaps' || taskType === 'listening') {
      return Object.values(answers).filter(v => v.trim()).length;
    }
    if (taskType === 'multiple_choice') return Object.keys(mcAnswers).length;
    if (taskType === 'matching') return Object.values(matchAnswers).filter(v => v).length;
    if (taskType === 'word_order') return Object.values(wordOrderState).filter(v => v.length > 0).length;
    return 0;
  };

  const filledCount = getFilledCount();
  const totalCount = gaps.length;
  const progressPercent = totalCount > 0 ? (filledCount / totalCount) * 100 : 0;

  const handleSubmit = async () => {
    if (!user || !publicationId || !assignment) return;
    setSubmitting(true);

    let currentAttemptId = attemptId;
    if (!currentAttemptId) {
      const { data: newAttempt, error } = await supabase.from('student_attempts').insert({
        publication_id: publicationId,
        student_id: user.id,
        attempt_number: 1,
        status: 'in_progress' as const,
      }).select().single();
      if (error || !newAttempt) { toast({ title: 'Ошибка', description: error?.message, variant: 'destructive' }); setSubmitting(false); return; }
      currentAttemptId = newAttempt.id;
      setAttemptId(currentAttemptId);
    }

    const resultMap: Record<string, boolean> = {};
    let correct = 0;

    const answerInserts = gaps.map((g, i) => {
      let studentAnswer = '';
      let isCorrect = false;

      if (taskType === 'fill_gaps' || taskType === 'listening') {
        studentAnswer = answers[g.id] || '';
        isCorrect = checkAnswer(g, studentAnswer);
      } else if (taskType === 'multiple_choice') {
        studentAnswer = mcAnswers[i] || '';
        isCorrect = studentAnswer.trim().toLowerCase() === g.correct_answer.trim().toLowerCase();
      } else if (taskType === 'matching') {
        studentAnswer = matchAnswers[g.id] || '';
        isCorrect = studentAnswer.trim().toLowerCase() === g.correct_answer.trim().toLowerCase();
      } else if (taskType === 'word_order') {
        studentAnswer = (wordOrderState[g.id] || []).join(' ');
        isCorrect = studentAnswer.trim().toLowerCase() === g.correct_answer.trim().toLowerCase();
      }

      resultMap[g.id] = isCorrect;
      if (isCorrect) correct++;

      return {
        attempt_id: currentAttemptId!,
        gap_id: g.id,
        student_answer: studentAnswer,
        is_correct: isCorrect,
      };
    });

    await supabase.from('student_answers').insert(answerInserts);
    await supabase.from('student_attempts').update({
      status: 'submitted' as const,
      score: correct,
      max_score: gaps.length,
      submitted_at: new Date().toISOString(),
    }).eq('id', currentAttemptId!);

    setResults(resultMap);
    setScore({ score: correct, max: gaps.length });
    setSubmitting(false);
    if (audioRef.current) { audioRef.current.pause(); setIsPlaying(false); }
  };

  /* ── Renderers ──────────────────────────────────────────────── */
  const renderGapText = () => {
    if (!assignment?.text_body) return null;
    const parts = assignment.text_body.split(/\{\{(.+?)\}\}/g);
    let gapIdx = 0;
    return parts.map((part: string, i: number) => {
      if (i % 2 === 0) return <span key={i}>{part}</span>;
      const gap = gaps[gapIdx];
      gapIdx++;
      if (!gap) return <span key={i}>[?]</span>;
      const isSubmitted = results !== null;
      const isCorrect = results?.[gap.id];
      return (
        <span key={i} className="inline-flex items-center mx-1 my-1 align-baseline">
          <input
            className={`w-28 sm:w-32 h-9 text-center text-sm font-semibold rounded-xl border-2 outline-none transition-all px-2 ${
              isSubmitted
                ? isCorrect ? 'border-success bg-success/10 text-foreground' : 'border-destructive bg-destructive/10 text-foreground'
                : answers[gap.id]?.trim() ? 'border-primary bg-primary/5 text-foreground' : 'border-border bg-card text-foreground'
            }`}
            value={answers[gap.id] || ''}
            onChange={e => setAnswers(prev => ({ ...prev, [gap.id]: e.target.value }))}
            disabled={isSubmitted}
            placeholder={gap.hint_text || `${gapIdx}`}
          />
          {isSubmitted && !isCorrect && (
            <span className="text-xs text-success ml-1.5 font-bold">{gap.correct_answer}</span>
          )}
        </span>
      );
    });
  };

  const renderMultipleChoice = () => {
    const questions = settings?.questions as any[] || [];
    if (questions.length === 0) {
      // Fallback: use gaps as questions
      return gaps.map((g, i) => {
        const isSubmitted = results !== null;
        const isCorrect = results?.[g.id];
        return (
          <Card key={g.id} className="shadow-card border-0">
            <CardContent className="pt-5 pb-4">
              <p className="font-display font-bold text-foreground mb-3">
                <span className="text-primary mr-2">{i + 1}.</span>
                {g.placeholder_text || `Вопрос ${i + 1}`}
              </p>
              <Input
                placeholder="Ваш ответ"
                value={mcAnswers[i] || ''}
                onChange={e => setMcAnswers(prev => ({ ...prev, [i]: e.target.value }))}
                disabled={isSubmitted}
                className={isSubmitted ? (isCorrect ? 'border-success' : 'border-destructive') : ''}
              />
              {isSubmitted && !isCorrect && (
                <p className="text-xs text-success mt-1 font-bold">Правильный ответ: {g.correct_answer}</p>
              )}
            </CardContent>
          </Card>
        );
      });
    }

    return questions.map((q: any, qi: number) => {
      const gap = gaps[qi];
      const isSubmitted = results !== null;
      const selectedId = mcAnswers[qi];
      return (
        <Card key={q.id || qi} className="shadow-card border-0">
          <CardContent className="pt-5 pb-4">
            <p className="font-display font-bold text-foreground mb-3">
              <span className="text-primary mr-2">{qi + 1}.</span>
              {q.question}
            </p>
            <div className="space-y-2">
              {(q.options || []).map((opt: any) => {
                const isSelected = selectedId === opt.text;
                let cls = 'border-border bg-card hover:border-primary/40';
                if (isSubmitted && opt.isCorrect) cls = 'border-success bg-success/10';
                else if (isSubmitted && isSelected && !opt.isCorrect) cls = 'border-destructive bg-destructive/10';
                else if (isSelected) cls = 'border-primary bg-primary/5';
                return (
                  <button
                    key={opt.id}
                    disabled={isSubmitted}
                    onClick={() => setMcAnswers(prev => ({ ...prev, [qi]: opt.text }))}
                    className={`w-full text-left p-3 rounded-xl border-2 transition-all ${cls}`}
                  >
                    <span className="text-sm font-medium text-foreground">{opt.text}</span>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      );
    });
  };

  const renderMatching = () => {
    const isSubmitted = results !== null;
    return (
      <div className="space-y-3">
        {gaps.map((g, i) => {
          const isCorrect = results?.[g.id];
          return (
            <div key={g.id} className="flex items-center gap-3">
              <div className={`flex-1 p-3 rounded-xl border-2 text-sm font-medium text-foreground ${
                isSubmitted ? (isCorrect ? 'border-success bg-success/10' : 'border-destructive bg-destructive/10') : 'border-primary/20 bg-primary/5'
              }`}>
                {g.placeholder_text || `${i + 1}`}
              </div>
              <ArrowLeftRight className="w-4 h-4 text-muted-foreground shrink-0" />
              <select
                className={`flex-1 p-3 rounded-xl border-2 text-sm font-medium text-foreground bg-card ${
                  isSubmitted ? (isCorrect ? 'border-success' : 'border-destructive') : 'border-border'
                }`}
                value={matchAnswers[g.id] || ''}
                onChange={e => setMatchAnswers(prev => ({ ...prev, [g.id]: e.target.value }))}
                disabled={isSubmitted}
              >
                <option value="">Выберите...</option>
                {shuffledMatchRight.map((r, ri) => (
                  <option key={ri} value={r}>{r}</option>
                ))}
              </select>
              {isSubmitted && !isCorrect && (
                <span className="text-xs text-success font-bold whitespace-nowrap">{g.correct_answer}</span>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderWordOrder = () => {
    const isSubmitted = results !== null;
    return (
      <div className="space-y-6">
        {gaps.map((g, i) => {
          const current = wordOrderState[g.id] || [];
          const allWords = shuffledWords[g.id] || [];
          const remaining = allWords.filter(w => {
            const usedCount = current.filter(c => c === w).length;
            const totalCount = allWords.filter(sw => sw === w).length;
            return usedCount < totalCount;
          });
          const isCorrect = results?.[g.id];
          return (
            <Card key={g.id} className={`shadow-card border-0 ${isSubmitted ? (isCorrect ? 'ring-2 ring-success' : 'ring-2 ring-destructive') : ''}`}>
              <CardContent className="pt-5 pb-4">
                <p className="text-xs text-muted-foreground mb-2 font-display font-semibold">Предложение {i + 1}</p>
                <div className={`min-h-[44px] p-3 rounded-xl border-2 border-dashed mb-3 flex flex-wrap gap-2 ${
                  isSubmitted ? (isCorrect ? 'border-success bg-success/5' : 'border-destructive bg-destructive/5') : 'border-primary/30 bg-primary/5'
                }`}>
                  {current.length === 0 && <span className="text-muted-foreground text-sm">Нажмите на слова...</span>}
                  {current.map((w, wi) => (
                    <button
                      key={wi}
                      disabled={isSubmitted}
                      onClick={() => setWordOrderState(prev => {
                        const arr = [...(prev[g.id] || [])];
                        arr.splice(wi, 1);
                        return { ...prev, [g.id]: arr };
                      })}
                      className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-80 transition-opacity"
                    >
                      {w}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {remaining.map((w, wi) => (
                    <button
                      key={`${w}-${wi}`}
                      disabled={isSubmitted}
                      onClick={() => setWordOrderState(prev => ({ ...prev, [g.id]: [...(prev[g.id] || []), w] }))}
                      className="px-3 py-1.5 rounded-lg bg-muted text-foreground text-sm font-medium hover:bg-muted/70 transition-colors"
                    >
                      {w}
                    </button>
                  ))}
                </div>
                {isSubmitted && !isCorrect && (
                  <p className="text-xs text-success mt-2 font-bold">Правильно: {g.correct_answer}</p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 rounded-xl gradient-primary animate-bounce" />
      </div>
    );
  }

  if (!assignment) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-muted-foreground">Задание не найдено</p>
      </div>
    );
  }

  const taskLabel = taskType === 'listening' ? 'Аудирование'
    : taskType === 'multiple_choice' ? 'Тест'
    : taskType === 'matching' ? 'Соединение'
    : taskType === 'word_order' ? 'Порядок слов'
    : 'Пропуски';

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card sticky top-0 z-20">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-display font-bold text-foreground truncate">{assignment.title}</h1>
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              {isListening && <Headphones className="w-3 h-3" />}
              {taskLabel}
            </span>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-3xl">
        {/* Score card */}
        {score && (
          <Card className={`shadow-card border-0 mb-6 ${score.score === score.max ? 'bg-success/5 ring-2 ring-success' : 'bg-warning/5'}`}>
            <CardContent className="pt-5 pb-4 text-center">
              <div className="text-4xl font-display font-bold text-foreground mb-1">
                {score.score} / {score.max}
              </div>
              <p className="text-muted-foreground">
                {score.score === score.max ? 'Отлично! 🎉' : 'Проверьте ошибки ниже'}
              </p>
            </CardContent>
          </Card>
        )}

        {/* Audio player */}
        {isListening && (
          <Card className="shadow-card border-0 mb-6 overflow-hidden">
            <div className="gradient-warm p-1" />
            <CardContent className="pt-5 pb-4">
              <audio ref={audioRef} src={assignment.audio_url} onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime || 0)} onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)} onEnded={() => setIsPlaying(false)} preload="auto" />
              <div className="flex items-center gap-2 mb-3">
                <Headphones className="w-5 h-5 text-accent" />
                <span className="font-display font-semibold text-foreground text-sm">Прослушайте и заполните</span>
              </div>
              <div className="mb-3">
                <div className="w-full h-2 bg-muted rounded-full cursor-pointer overflow-hidden" onClick={e => { if (!audioRef.current || !duration) return; const rect = e.currentTarget.getBoundingClientRect(); audioRef.current.currentTime = ((e.clientX - rect.left) / rect.width) * duration; }}>
                  <div className="h-full bg-accent rounded-full transition-all duration-150" style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }} />
                </div>
                <div className="flex justify-between mt-1">
                  <span className="text-xs text-muted-foreground">{formatTime(currentTime)}</span>
                  <span className="text-xs text-muted-foreground">{formatTime(duration)}</span>
                </div>
              </div>
              <div className="flex items-center justify-center gap-3">
                <Button variant="ghost" size="icon" onClick={rewind5s}><SkipBack className="w-4 h-4" /></Button>
                <button onClick={togglePlay} className="w-14 h-14 rounded-full gradient-warm flex items-center justify-center shadow-card hover:opacity-90 transition-opacity">
                  {isPlaying ? <Pause className="w-7 h-7 text-primary-foreground" /> : <Play className="w-7 h-7 text-primary-foreground ml-0.5" />}
                </button>
                <Button variant="ghost" size="icon" onClick={restartAudio}><RotateCcw className="w-4 h-4" /></Button>
              </div>
              {playsCount > 0 && <p className="text-xs text-muted-foreground text-center mt-2">Прослушано: {playsCount}</p>}
            </CardContent>
          </Card>
        )}

        {/* Progress */}
        {!results && totalCount > 0 && (
          <div className="mb-4">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-muted-foreground">Выполнено</span>
              <span className="text-xs font-medium text-foreground">{filledCount} / {totalCount}</span>
            </div>
            <Progress value={progressPercent} className="h-2" />
          </div>
        )}

        {assignment.instruction && (
          <p className="text-muted-foreground italic mb-4 text-sm">{assignment.instruction}</p>
        )}

        {/* Task content */}
        {(taskType === 'fill_gaps' || taskType === 'listening') && (
          <Card className="shadow-card border-0">
            <CardContent className="pt-6">
              <div className="text-foreground leading-loose text-lg whitespace-pre-wrap">
                {renderGapText()}
              </div>
            </CardContent>
          </Card>
        )}

        {taskType === 'multiple_choice' && (
          <div className="space-y-4">{renderMultipleChoice()}</div>
        )}

        {taskType === 'matching' && (
          <Card className="shadow-card border-0">
            <CardContent className="pt-6">{renderMatching()}</CardContent>
          </Card>
        )}

        {taskType === 'word_order' && renderWordOrder()}

        {/* Submit */}
        {!results && (
          <Button variant="hero" size="lg" className="w-full mt-6" onClick={handleSubmit} disabled={submitting || filledCount === 0}>
            <Send className="w-4 h-4 mr-2" />
            {submitting ? 'Отправка...' : `Проверить (${filledCount}/${totalCount})`}
          </Button>
        )}

        {results && (
          <Button variant="outline" className="w-full mt-4" onClick={() => navigate('/')}>
            Вернуться к заданиям
          </Button>
        )}
      </main>
    </div>
  );
}
