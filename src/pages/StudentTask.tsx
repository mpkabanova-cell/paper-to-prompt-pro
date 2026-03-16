import { useState, useEffect, useRef, useCallback } from 'react';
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
  Volume2, Headphones, SkipBack
} from 'lucide-react';

interface GapInfo {
  id: string;
  gap_order: number;
  correct_answer: string;
  accepted_answers: string[] | null;
  hint_text: string | null;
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

  // Audio state
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playsCount, setPlaysCount] = useState(0);

  const isListening = assignment?.task_type === 'listening' && assignment?.audio_url;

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

      if (gapsData) setGaps(gapsData as GapInfo[]);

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
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
      if (!isPlaying && audioRef.current.currentTime === 0) {
        setPlaysCount(prev => prev + 1);
      }
    }
    setIsPlaying(!isPlaying);
  }, [isPlaying]);

  const restartAudio = useCallback(() => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = 0;
    audioRef.current.play();
    setIsPlaying(true);
    setPlaysCount(prev => prev + 1);
  }, []);

  const rewind5s = useCallback(() => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 5);
  }, []);

  const formatTime = (t: number) => {
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const checkAnswer = (gap: GapInfo, answer: string): boolean => {
    const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const correct = normalize(gap.correct_answer);
    const studentAns = normalize(answer);
    if (correct === studentAns) return true;
    const accepted = Array.isArray(gap.accepted_answers) ? gap.accepted_answers : [];
    return accepted.some(a => normalize(String(a)) === studentAns);
  };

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

      if (error || !newAttempt) {
        toast({ title: 'Ошибка', description: error?.message, variant: 'destructive' });
        setSubmitting(false);
        return;
      }
      currentAttemptId = newAttempt.id;
      setAttemptId(currentAttemptId);
    }

    const resultMap: Record<string, boolean> = {};
    let correct = 0;
    const answerInserts = gaps.map(g => {
      const studentAnswer = answers[g.id] || '';
      const isCorrect = checkAnswer(g, studentAnswer);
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

    // Pause audio on submit
    if (audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
  };

  const filledCount = Object.values(answers).filter(v => v.trim()).length;
  const progressPercent = gaps.length > 0 ? (filledCount / gaps.length) * 100 : 0;

  const renderText = () => {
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
        <span key={i} className="inline-flex items-center mx-1 my-1">
          <Input
            className={`w-32 h-8 text-center text-sm font-medium inline-block transition-colors ${
              isSubmitted
                ? isCorrect
                  ? 'border-success bg-success/10 text-success'
                  : 'border-destructive bg-destructive/10 text-destructive'
                : answers[gap.id]?.trim()
                  ? 'border-primary bg-primary/5'
                  : 'border-primary/30'
            }`}
            value={answers[gap.id] || ''}
            onChange={e => setAnswers(prev => ({ ...prev, [gap.id]: e.target.value }))}
            disabled={isSubmitted}
            placeholder={gap.hint_text || `${gapIdx}`}
          />
          {isSubmitted && !isCorrect && (
            <span className="text-xs text-success ml-1 font-medium">{gap.correct_answer}</span>
          )}
        </span>
      );
    });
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

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-display font-bold text-foreground truncate">{assignment.title}</h1>
            {isListening && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Headphones className="w-3 h-3" /> Аудирование
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-3xl">
        {/* Score card */}
        {score && (
          <Card className={`shadow-card border-0 mb-6 ${score.score === score.max ? 'bg-success/5' : 'bg-warning/5'}`}>
            <CardContent className="pt-5 pb-4 text-center">
              <div className="text-3xl font-display font-bold text-foreground mb-1">
                {score.score} / {score.max}
              </div>
              <p className="text-muted-foreground">
                {score.score === score.max ? 'Отлично! Всё правильно! 🎉' : 'Проверьте ошибки ниже'}
              </p>
            </CardContent>
          </Card>
        )}

        {/* Audio player for listening tasks */}
        {isListening && (
          <Card className="shadow-card border-0 mb-6 overflow-hidden">
            <div className="gradient-warm p-1" />
            <CardContent className="pt-5 pb-4">
              <audio
                ref={audioRef}
                src={assignment.audio_url}
                onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime || 0)}
                onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
                onEnded={() => setIsPlaying(false)}
                preload="auto"
              />

              <div className="flex items-center gap-2 mb-3">
                <Headphones className="w-5 h-5 text-accent" />
                <span className="font-display font-semibold text-foreground text-sm">Прослушайте аудио и заполните пропуски</span>
              </div>

              {/* Progress bar */}
              <div className="mb-3">
                <div
                  className="w-full h-2 bg-muted rounded-full cursor-pointer overflow-hidden"
                  onClick={(e) => {
                    if (!audioRef.current || !duration) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pct = (e.clientX - rect.left) / rect.width;
                    audioRef.current.currentTime = pct * duration;
                  }}
                >
                  <div
                    className="h-full bg-accent rounded-full transition-all duration-150"
                    style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }}
                  />
                </div>
                <div className="flex justify-between mt-1">
                  <span className="text-xs text-muted-foreground">{formatTime(currentTime)}</span>
                  <span className="text-xs text-muted-foreground">{formatTime(duration)}</span>
                </div>
              </div>

              {/* Controls */}
              <div className="flex items-center justify-center gap-3">
                <Button variant="ghost" size="icon" onClick={rewind5s} disabled={!duration}>
                  <SkipBack className="w-4 h-4" />
                </Button>
                <button
                  onClick={togglePlay}
                  className="w-14 h-14 rounded-full gradient-warm flex items-center justify-center shadow-card hover:opacity-90 transition-opacity"
                >
                  {isPlaying ? (
                    <Pause className="w-7 h-7 text-primary-foreground" />
                  ) : (
                    <Play className="w-7 h-7 text-primary-foreground ml-0.5" />
                  )}
                </button>
                <Button variant="ghost" size="icon" onClick={restartAudio} disabled={!duration}>
                  <RotateCcw className="w-4 h-4" />
                </Button>
              </div>

              {playsCount > 0 && (
                <p className="text-xs text-muted-foreground text-center mt-2">
                  Прослушано: {playsCount} {playsCount === 1 ? 'раз' : 'раз(а)'}
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {/* Progress indicator */}
        {!results && gaps.length > 0 && (
          <div className="mb-4">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-muted-foreground">Заполнено</span>
              <span className="text-xs font-medium text-foreground">{filledCount} / {gaps.length}</span>
            </div>
            <Progress value={progressPercent} className="h-2" />
          </div>
        )}

        {assignment.instruction && (
          <p className="text-muted-foreground italic mb-4">{assignment.instruction}</p>
        )}

        <Card className="shadow-card border-0">
          <CardContent className="pt-6">
            <div className="text-foreground leading-loose text-lg whitespace-pre-wrap">
              {renderText()}
            </div>
          </CardContent>
        </Card>

        {!results && (
          <Button variant="hero" size="lg" className="w-full mt-6" onClick={handleSubmit} disabled={submitting || filledCount === 0}>
            <Send className="w-4 h-4 mr-2" />
            {submitting ? 'Отправка...' : `Отправить ответы (${filledCount}/${gaps.length})`}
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
