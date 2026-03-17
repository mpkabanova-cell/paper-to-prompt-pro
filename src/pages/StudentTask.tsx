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
  Headphones, SkipBack, ArrowLeftRight, GripVertical
} from 'lucide-react';
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors,
  DragEndEvent
} from '@dnd-kit/core';
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates,
  horizontalListSortingStrategy, useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface GapInfo {
  id: string; gap_order: number; correct_answer: string;
  accepted_answers: string[] | null; hint_text: string | null;
  placeholder_text: string | null; check_mode: string | null;
}

interface BlockDef {
  type: 'text' | 'mechanic';
  id: string;
  content?: string;
  mechanic?: string;
  textBody?: string;
  audioUrl?: string;
  mcQuestions?: any[];
  matchPairs?: any[];
  wordOrderSentences?: any[];
  gaps?: any[];
}

function SortableWord({ id, word }: { id: string; word: string }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1, touchAction: 'none' as const };
  return (
    <span ref={setNodeRef} style={style} {...attributes} {...listeners}
      className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold cursor-grab active:cursor-grabbing select-none inline-flex items-center gap-1">
      <GripVertical className="w-3 h-3 opacity-50" />{word}
    </span>
  );
}

export default function StudentTask() {
  const { publicationId } = useParams();
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [assignment, setAssignment] = useState<any>(null);
  const [blocks, setBlocks] = useState<BlockDef[]>([]);
  const [gaps, setGaps] = useState<GapInfo[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, boolean> | null>(null);
  const [score, setScore] = useState<{ score: number; max: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [attemptId, setAttemptId] = useState<string | null>(null);

  const [mcAnswers, setMcAnswers] = useState<Record<number, string>>({});
  const [matchAnswers, setMatchAnswers] = useState<Record<string, string>>({});
  const [wordOrderState, setWordOrderState] = useState<Record<string, string[]>>({});
  const [shuffledMatchRight, setShuffledMatchRight] = useState<Record<string, string[]>>({});
  const [shuffledWords, setShuffledWords] = useState<Record<string, string[]>>({});

  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({});
  const [playingAudio, setPlayingAudio] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  useEffect(() => {
    if (!user || !publicationId) return;
    const load = async () => {
      const { data: pub } = await supabase
        .from('task_publications').select('*, assignments(*)').eq('id', publicationId).maybeSingle();
      if (!pub) { setLoading(false); return; }
      const a = pub.assignments as any;
      setAssignment(a);

      const settings = a.settings_json as any;
      const { data: gapsData } = await supabase
        .from('gaps').select('*').eq('assignment_id', a.id).order('gap_order');
      if (gapsData) setGaps(gapsData as GapInfo[]);

      // Multi-block format
      if (settings?.blocks && Array.isArray(settings.blocks)) {
        setBlocks(settings.blocks);
        // Setup shuffle for matching blocks
        const matchShuffled: Record<string, string[]> = {};
        const wordShuffled: Record<string, string[]> = {};
        settings.blocks.forEach((b: any) => {
          if (b.type !== 'mechanic') return;
          if (b.mechanic === 'matching' && b.matchPairs) {
            matchShuffled[b.id] = [...b.matchPairs].sort(() => Math.random() - 0.5).map((p: any) => p.right);
          }
          if (b.mechanic === 'word_order' && b.wordOrderSentences) {
            b.wordOrderSentences.forEach((s: any) => {
              const words = s.correct.split(/\s+/).filter(Boolean);
              wordShuffled[s.id] = [...words].sort(() => Math.random() - 0.5).map((w: string, i: number) => `${w}__${i}`);
            });
          }
        });
        setShuffledMatchRight(matchShuffled);
        setShuffledWords(wordShuffled);
      } else {
        // Legacy single-mechanic → convert to single block
        const legacyBlock: BlockDef = {
          type: 'mechanic', id: 'legacy', mechanic: a.task_type,
          textBody: a.text_body, audioUrl: a.audio_url,
          mcQuestions: settings?.questions, matchPairs: settings?.pairs,
          wordOrderSentences: settings?.sentences,
        };
        setBlocks([legacyBlock]);
        if (a.task_type === 'matching' && gapsData) {
          setShuffledMatchRight({ legacy: [...gapsData.map(g => g.correct_answer)].sort(() => Math.random() - 0.5) });
        }
        if (a.task_type === 'word_order' && gapsData) {
          const ws: Record<string, string[]> = {};
          gapsData.forEach(g => {
            const words = g.correct_answer.split(/\s+/).filter(Boolean);
            ws[g.id] = [...words].sort(() => Math.random() - 0.5).map((w, i) => `${w}__${i}`);
          });
          setShuffledWords(ws);
        }
      }

      const { data: existingAttempt } = await supabase
        .from('student_attempts').select('*')
        .eq('publication_id', publicationId).eq('student_id', user.id).eq('status', 'in_progress').maybeSingle();
      if (existingAttempt) setAttemptId(existingAttempt.id);
      setLoading(false);
    };
    load();
  }, [user, publicationId]);

  const checkAnswer = (gap: GapInfo, answer: string): boolean => {
    const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const correct = normalize(gap.correct_answer);
    const studentAns = normalize(answer);
    if (correct === studentAns) return true;
    const accepted = Array.isArray(gap.accepted_answers) ? gap.accepted_answers : [];
    return accepted.some(a => normalize(String(a)) === studentAns);
  };

  const getFilledCount = () => {
    let count = 0;
    // Count gap-based answers
    count += Object.values(answers).filter(v => v.trim()).length;
    count += Object.keys(mcAnswers).length;
    count += Object.values(matchAnswers).filter(v => v).length;
    count += Object.values(wordOrderState).filter(v => v.length > 0).length;
    return count;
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
        publication_id: publicationId, student_id: user.id, attempt_number: 1, status: 'in_progress' as const,
      }).select().single();
      if (error || !newAttempt) { toast({ title: 'Ошибка', variant: 'destructive' }); setSubmitting(false); return; }
      currentAttemptId = newAttempt.id;
      setAttemptId(currentAttemptId);
    }

    const resultMap: Record<string, boolean> = {};
    let correct = 0;
    let mcIdx = 0;

    const answerInserts = gaps.map((g) => {
      let studentAnswer = '';
      let isCorrect = false;

      // Determine which mechanic this gap belongs to based on blocks
      const isLegacy = blocks.length === 1 && blocks[0].id === 'legacy';
      const mechanic = isLegacy ? blocks[0].mechanic : findMechanicForGap(g);

      if (mechanic === 'fill_gaps' || mechanic === 'listening') {
        studentAnswer = answers[g.id] || '';
        isCorrect = checkAnswer(g, studentAnswer);
      } else if (mechanic === 'multiple_choice') {
        studentAnswer = mcAnswers[mcIdx] || '';
        isCorrect = studentAnswer.trim().toLowerCase() === g.correct_answer.trim().toLowerCase();
        mcIdx++;
      } else if (mechanic === 'matching') {
        studentAnswer = matchAnswers[g.id] || '';
        isCorrect = studentAnswer.trim().toLowerCase() === g.correct_answer.trim().toLowerCase();
      } else if (mechanic === 'word_order') {
        studentAnswer = (wordOrderState[g.id] || []).map(w => w.split('__')[0]).join(' ');
        isCorrect = studentAnswer.trim().toLowerCase() === g.correct_answer.trim().toLowerCase();
      }

      resultMap[g.id] = isCorrect;
      if (isCorrect) correct++;
      return { attempt_id: currentAttemptId!, gap_id: g.id, student_answer: studentAnswer, is_correct: isCorrect };
    });

    await supabase.from('student_answers').insert(answerInserts);
    await supabase.from('student_attempts').update({
      status: 'submitted' as const, score: correct, max_score: gaps.length, submitted_at: new Date().toISOString(),
    }).eq('id', currentAttemptId!);

    setResults(resultMap);
    setScore({ score: correct, max: gaps.length });
    setSubmitting(false);
  };

  // Helper to determine which mechanic a gap belongs to
  const findMechanicForGap = (gap: GapInfo): string => {
    // For multi-block, we use gap_order to map to blocks sequentially
    let gapCounter = 0;
    for (const block of blocks) {
      if (block.type !== 'mechanic') continue;
      if (block.mechanic === 'fill_gaps' || block.mechanic === 'listening') {
        const regex = /\{\{(.+?)\}\}/g;
        let match;
        while ((match = regex.exec(block.textBody || '')) !== null) {
          gapCounter++;
          if (gapCounter === gap.gap_order) return block.mechanic!;
        }
      } else if (block.mechanic === 'multiple_choice') {
        const count = (block.mcQuestions || []).length;
        if (gap.gap_order <= gapCounter + count && gap.gap_order > gapCounter) return 'multiple_choice';
        gapCounter += count;
      } else if (block.mechanic === 'matching') {
        const count = (block.matchPairs || []).length;
        if (gap.gap_order <= gapCounter + count && gap.gap_order > gapCounter) return 'matching';
        gapCounter += count;
      } else if (block.mechanic === 'word_order') {
        const count = (block.wordOrderSentences || []).length;
        if (gap.gap_order <= gapCounter + count && gap.gap_order > gapCounter) return 'word_order';
        gapCounter += count;
      }
    }
    return 'fill_gaps';
  };

  /* ── Renderers ──────────────────────────────────────────── */
  const renderTextBlock = (block: BlockDef) => (
    <Card key={block.id} className="shadow-card border-0">
      <CardContent className="pt-5 pb-4">
        <div className="prose prose-sm max-w-none text-foreground" dangerouslySetInnerHTML={{ __html: block.content || '' }} />
      </CardContent>
    </Card>
  );

  const renderGapText = (block: BlockDef) => {
    const text = block.textBody || '';
    const parts = text.split(/\{\{(.+?)\}\}/g);
    let gapIdx = 0;
    // Find the starting gap index for this block
    let startGap = 0;
    for (const b of blocks) {
      if (b.id === block.id) break;
      if (b.type === 'mechanic' && (b.mechanic === 'fill_gaps' || b.mechanic === 'listening')) {
        const regex = /\{\{(.+?)\}\}/g;
        let m;
        while ((m = regex.exec(b.textBody || '')) !== null) startGap++;
      }
    }

    return parts.map((part: string, i: number) => {
      if (i % 2 === 0) return <span key={i}>{part}</span>;
      const gap = gaps[startGap + gapIdx]; gapIdx++;
      if (!gap) return <span key={i}>[?]</span>;
      const isSubmitted = results !== null;
      const isCorrect = results?.[gap.id];
      return (
        <span key={i} className="inline-flex items-center mx-1 my-1 align-baseline">
          <input
            className={`w-28 sm:w-32 h-9 text-center text-sm font-semibold rounded-xl border-2 outline-none transition-all px-2 ${
              isSubmitted ? isCorrect ? 'border-success bg-success/10 text-foreground' : 'border-destructive bg-destructive/10 text-foreground'
                : answers[gap.id]?.trim() ? 'border-primary bg-primary/5 text-foreground' : 'border-border bg-card text-foreground'
            }`}
            value={answers[gap.id] || ''}
            onChange={e => setAnswers(prev => ({ ...prev, [gap.id]: e.target.value }))}
            disabled={isSubmitted}
            placeholder={gap.hint_text || `${startGap + gapIdx}`}
          />
          {isSubmitted && !isCorrect && <span className="text-xs text-success ml-1.5 font-bold">{gap.correct_answer}</span>}
        </span>
      );
    });
  };

  const renderMcBlock = (block: BlockDef) => {
    const questions = block.mcQuestions || [];
    const isSubmitted = results !== null;

    // Find starting gap index
    let startGap = 0;
    for (const b of blocks) {
      if (b.id === block.id) break;
      if (b.type === 'mechanic') {
        if (b.mechanic === 'fill_gaps' || b.mechanic === 'listening') {
          const regex = /\{\{(.+?)\}\}/g;
          let m;
          while ((m = regex.exec(b.textBody || '')) !== null) startGap++;
        } else if (b.mechanic === 'multiple_choice') startGap += (b.mcQuestions || []).length;
        else if (b.mechanic === 'matching') startGap += (b.matchPairs || []).length;
        else if (b.mechanic === 'word_order') startGap += (b.wordOrderSentences || []).length;
      }
    }

    if (questions.length > 0) {
      return questions.map((q: any, qi: number) => {
        const gap = gaps[startGap + qi];
        const selectedId = mcAnswers[startGap + qi];
        const isCorrect = gap ? results?.[gap.id] : undefined;
        return (
          <Card key={q.id || qi} className="shadow-card border-0">
            <CardContent className="pt-5 pb-4">
              <p className="font-display font-bold text-foreground mb-3"><span className="text-primary mr-2">{qi + 1}.</span>{q.question}</p>
              <div className="space-y-2">
                {(q.options || []).map((opt: any) => {
                  const isSelected = selectedId === opt.text;
                  let cls = 'border-border bg-card hover:border-primary/40';
                  if (isSubmitted && opt.isCorrect) cls = 'border-success bg-success/10';
                  else if (isSubmitted && isSelected && !opt.isCorrect) cls = 'border-destructive bg-destructive/10';
                  else if (isSelected) cls = 'border-primary bg-primary/5';
                  return (
                    <button key={opt.id} disabled={isSubmitted}
                      onClick={() => setMcAnswers(prev => ({ ...prev, [startGap + qi]: opt.text }))}
                      className={`w-full text-left p-3 rounded-xl border-2 transition-all ${cls}`}>
                      <span className="text-sm font-medium text-foreground">{opt.text}</span>
                    </button>
                  );
                })}
              </div>
              {isSubmitted && gap && !isCorrect && <p className="text-xs text-success mt-2 font-bold">Правильный ответ: {gap.correct_answer}</p>}
            </CardContent>
          </Card>
        );
      });
    }

    // Fallback for legacy MC without questions in settings
    return gaps.slice(startGap).map((g, i) => {
      const isCorrect = results?.[g.id];
      return (
        <Card key={g.id} className="shadow-card border-0">
          <CardContent className="pt-5 pb-4">
            <p className="font-display font-bold text-foreground mb-3"><span className="text-primary mr-2">{i + 1}.</span>{g.placeholder_text || `Вопрос ${i + 1}`}</p>
            <Input placeholder="Ваш ответ" value={mcAnswers[startGap + i] || ''} onChange={e => setMcAnswers(prev => ({ ...prev, [startGap + i]: e.target.value }))}
              disabled={isSubmitted} className={isSubmitted ? (isCorrect ? 'border-success' : 'border-destructive') : ''} />
            {isSubmitted && !isCorrect && <p className="text-xs text-success mt-1 font-bold">Правильно: {g.correct_answer}</p>}
          </CardContent>
        </Card>
      );
    });
  };

  const renderMatchBlock = (block: BlockDef) => {
    const isSubmitted = results !== null;
    const shuffled = shuffledMatchRight[block.id] || [];

    // Find starting gap
    let startGap = 0;
    for (const b of blocks) {
      if (b.id === block.id) break;
      if (b.type === 'mechanic') {
        if (b.mechanic === 'fill_gaps' || b.mechanic === 'listening') {
          const regex = /\{\{(.+?)\}\}/g;
          let m;
          while ((m = regex.exec(b.textBody || '')) !== null) startGap++;
        } else if (b.mechanic === 'multiple_choice') startGap += (b.mcQuestions || []).length;
        else if (b.mechanic === 'matching') startGap += (b.matchPairs || []).length;
        else if (b.mechanic === 'word_order') startGap += (b.wordOrderSentences || []).length;
      }
    }

    const blockGaps = gaps.slice(startGap, startGap + (block.matchPairs || []).length);

    return (
      <div className="space-y-3">
        {blockGaps.map((g, i) => {
          const isCorrect = results?.[g.id];
          return (
            <div key={g.id} className={`flex items-center gap-3 p-3 rounded-xl border-2 transition-all ${
              isSubmitted ? (isCorrect ? 'border-success bg-success/5' : 'border-destructive bg-destructive/5') : 'border-border'
            }`}>
              <div className="flex-1 p-2 rounded-lg bg-primary/5 text-sm font-medium text-foreground">{g.placeholder_text || `${i + 1}`}</div>
              <ArrowLeftRight className="w-4 h-4 text-muted-foreground shrink-0" />
              <select className="flex-1 p-2 rounded-lg border border-border bg-card text-sm font-medium text-foreground"
                value={matchAnswers[g.id] || ''} onChange={e => setMatchAnswers(prev => ({ ...prev, [g.id]: e.target.value }))}
                disabled={isSubmitted}>
                <option value="">Выберите...</option>
                {shuffled.map((r, ri) => <option key={ri} value={r}>{r}</option>)}
              </select>
              {isSubmitted && !isCorrect && <span className="text-xs text-success font-bold whitespace-nowrap">{g.correct_answer}</span>}
            </div>
          );
        })}
      </div>
    );
  };

  const renderWordOrderBlock = (block: BlockDef) => {
    const isSubmitted = results !== null;

    let startGap = 0;
    for (const b of blocks) {
      if (b.id === block.id) break;
      if (b.type === 'mechanic') {
        if (b.mechanic === 'fill_gaps' || b.mechanic === 'listening') {
          const regex = /\{\{(.+?)\}\}/g;
          let m;
          while ((m = regex.exec(b.textBody || '')) !== null) startGap++;
        } else if (b.mechanic === 'multiple_choice') startGap += (b.mcQuestions || []).length;
        else if (b.mechanic === 'matching') startGap += (b.matchPairs || []).length;
        else if (b.mechanic === 'word_order') startGap += (b.wordOrderSentences || []).length;
      }
    }

    const blockGaps = gaps.slice(startGap, startGap + (block.wordOrderSentences || []).length);

    return (
      <div className="space-y-6">
        {blockGaps.map((g, i) => {
          const allWordIds = shuffledWords[g.id] || [];
          const placed = wordOrderState[g.id] || [];
          const remaining = allWordIds.filter(wid => !placed.includes(wid));
          const isCorrect = results?.[g.id];
          return (
            <Card key={g.id} className={`shadow-card border-0 ${isSubmitted ? (isCorrect ? 'ring-2 ring-success' : 'ring-2 ring-destructive') : ''}`}>
              <CardContent className="pt-5 pb-4">
                <p className="text-xs text-muted-foreground mb-2 font-display font-semibold">Предложение {i + 1}</p>
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => {
                  const { active, over } = event;
                  if (!over || active.id === over.id) return;
                  setWordOrderState(prev => {
                    const current = prev[g.id] || [];
                    const oldIdx = current.indexOf(active.id as string);
                    const newIdx = current.indexOf(over.id as string);
                    if (oldIdx === -1 || newIdx === -1) return prev;
                    return { ...prev, [g.id]: arrayMove(current, oldIdx, newIdx) };
                  });
                }}>
                  <SortableContext items={placed} strategy={horizontalListSortingStrategy}>
                    <div className={`min-h-[48px] p-3 rounded-xl border-2 border-dashed mb-3 flex flex-wrap gap-2 ${
                      isSubmitted ? (isCorrect ? 'border-success bg-success/5' : 'border-destructive bg-destructive/5') : 'border-primary/30 bg-primary/5'
                    }`}>
                      {placed.length === 0 && <span className="text-muted-foreground text-sm">Перетащите или нажмите...</span>}
                      {placed.map(wid => <SortableWord key={wid} id={wid} word={wid.split('__')[0]} />)}
                    </div>
                  </SortableContext>
                </DndContext>
                <div className="flex flex-wrap gap-2">
                  {remaining.map(wid => (
                    <button key={wid} disabled={isSubmitted}
                      onClick={() => setWordOrderState(prev => ({ ...prev, [g.id]: [...(prev[g.id] || []), wid] }))}
                      className="px-3 py-1.5 rounded-lg bg-muted text-foreground text-sm font-medium hover:bg-muted/70 transition-colors">
                      {wid.split('__')[0]}
                    </button>
                  ))}
                </div>
                {isSubmitted && !isCorrect && <p className="text-xs text-success mt-2 font-bold">Правильно: {g.correct_answer}</p>}
              </CardContent>
            </Card>
          );
        })}
      </div>
    );
  };

  const renderMechanicBlock = (block: BlockDef) => {
    if (block.mechanic === 'fill_gaps' || block.mechanic === 'listening') {
      return (
        <div key={block.id}>
          {block.mechanic === 'listening' && block.audioUrl && (
            <Card className="shadow-card border-0 mb-4 overflow-hidden">
              <div className="gradient-warm p-1" />
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center gap-2 mb-2">
                  <Headphones className="w-4 h-4 text-accent" />
                  <span className="font-display font-semibold text-foreground text-sm">Прослушайте</span>
                </div>
                <audio controls src={block.audioUrl} className="w-full h-10" />
              </CardContent>
            </Card>
          )}
          <Card className="shadow-card border-0">
            <CardContent className="pt-6">
              <div className="text-foreground leading-loose text-lg whitespace-pre-wrap">{renderGapText(block)}</div>
            </CardContent>
          </Card>
        </div>
      );
    }
    if (block.mechanic === 'multiple_choice') {
      return <div key={block.id} className="space-y-4">{renderMcBlock(block)}</div>;
    }
    if (block.mechanic === 'matching') {
      return <Card key={block.id} className="shadow-card border-0"><CardContent className="pt-6">{renderMatchBlock(block)}</CardContent></Card>;
    }
    if (block.mechanic === 'word_order') {
      return <div key={block.id}>{renderWordOrderBlock(block)}</div>;
    }
    return null;
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-background"><div className="w-8 h-8 rounded-xl gradient-primary animate-bounce" /></div>;
  }
  if (!assignment) {
    return <div className="min-h-screen flex items-center justify-center bg-background"><p className="text-muted-foreground">Задание не найдено</p></div>;
  }

  return (
    <div className="min-h-screen bg-background safe-bottom">
      <header className="border-b border-border/50 bg-card/80 backdrop-blur-xl sticky top-0 z-20">
        <div className="container mx-auto px-4 py-3 flex items-center gap-2 sm:gap-3">
          <Button variant="ghost" size="icon" className="shrink-0" onClick={() => navigate('/')}><ArrowLeft className="w-4 h-4" /></Button>
          <div className="flex-1 min-w-0">
            <h1 className="text-sm sm:text-lg font-display font-extrabold text-foreground truncate">{assignment.title}</h1>
            <span className="text-xs text-muted-foreground">{blocks.length > 1 ? `${blocks.length} блоков` : ''}</span>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-4 sm:py-6 max-w-3xl space-y-4">
        {score && (
          <Card className={`shadow-card border-0 ${score.score === score.max ? 'bg-success/5 ring-2 ring-success' : 'bg-warning/5'}`}>
            <CardContent className="pt-5 pb-4 text-center">
              <div className="text-4xl font-display font-bold text-foreground mb-1">{score.score} / {score.max}</div>
              <p className="text-muted-foreground">{score.score === score.max ? 'Отлично! 🎉' : 'Проверьте ошибки ниже'}</p>
            </CardContent>
          </Card>
        )}

        {!results && totalCount > 0 && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-muted-foreground">Выполнено</span>
              <span className="text-xs font-medium text-foreground">{filledCount} / {totalCount}</span>
            </div>
            <Progress value={progressPercent} className="h-2" />
          </div>
        )}

        {assignment.instruction && <p className="text-muted-foreground italic text-sm">{assignment.instruction}</p>}

        {blocks.map(block =>
          block.type === 'text' ? renderTextBlock(block) : renderMechanicBlock(block)
        )}

        {!results && totalCount > 0 && (
          <Button variant="hero" size="lg" className="w-full" onClick={handleSubmit} disabled={submitting || filledCount === 0}>
            <Send className="w-4 h-4 mr-2" />{submitting ? 'Отправка...' : `Проверить (${filledCount}/${totalCount})`}
          </Button>
        )}
        {results && <Button variant="outline" className="w-full" onClick={() => navigate('/')}>Вернуться к заданиям</Button>}
      </main>
    </div>
  );
}
