import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, Eye, Sparkles, Loader2, Save, Wand2,
  Headphones, FileText, Upload, X, Play, Pause,
  ListChecks, ArrowLeftRight, GripVertical, Plus, Trash2, EyeOff
} from 'lucide-react';

/* ── Types ───────────────────────────────────────────────────── */
interface GapData {
  id: string;
  word: string;
  accepted: string[];
  hint: string;
}

interface McOption {
  id: string;
  text: string;
  isCorrect: boolean;
}

interface McQuestion {
  id: string;
  question: string;
  options: McOption[];
}

interface MatchPair {
  id: string;
  left: string;
  right: string;
}

type TaskMode = 'fill_gaps' | 'listening' | 'multiple_choice' | 'matching' | 'word_order';

const TASK_TYPES: { mode: TaskMode; icon: any; label: string; desc: string; gradient: string }[] = [
  { mode: 'fill_gaps', icon: FileText, label: 'Пропуски', desc: 'Заполни пробелы', gradient: 'gradient-primary' },
  { mode: 'multiple_choice', icon: ListChecks, label: 'Выбор', desc: 'Выбери ответ', gradient: 'gradient-accent' },
  { mode: 'matching', icon: ArrowLeftRight, label: 'Соединение', desc: 'Соедини пары', gradient: 'gradient-warm' },
  { mode: 'word_order', icon: GripVertical, label: 'Порядок', desc: 'Расставь слова', gradient: 'gradient-hero' },
  { mode: 'listening', icon: Headphones, label: 'Аудирование', desc: 'Слушай и пиши', gradient: 'gradient-warm' },
];

export default function CreateAssignment() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const audioInputRef = useRef<HTMLInputElement>(null);
  const audioPlayerRef = useRef<HTMLAudioElement>(null);

  const [taskMode, setTaskMode] = useState<TaskMode>(
    (searchParams.get('mode') as TaskMode) || 'fill_gaps'
  );
  const [title, setTitle] = useState(searchParams.get('title') || '');
  const [instruction, setInstruction] = useState(searchParams.get('instruction') || '');
  const [textBody, setTextBody] = useState(searchParams.get('text') || '');
  const [gaps, setGaps] = useState<GapData[]>([]);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiAnswersLoading, setAiAnswersLoading] = useState(false);

  // MC state
  const [mcQuestions, setMcQuestions] = useState<McQuestion[]>([]);
  // Matching state
  const [matchPairs, setMatchPairs] = useState<MatchPair[]>([]);
  // Word order state
  const [wordOrderSentences, setWordOrderSentences] = useState<{ id: string; correct: string }[]>([]);

  // Audio state
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [audioUploading, setAudioUploading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  // Preview interactive state
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, string>>({});
  const [previewResults, setPreviewResults] = useState<Record<string, boolean> | null>(null);
  const [previewMcAnswers, setPreviewMcAnswers] = useState<Record<string, string>>({});
  const [previewMatchAnswers, setPreviewMatchAnswers] = useState<Record<string, string>>({});
  const [previewWordOrder, setPreviewWordOrder] = useState<Record<string, string[]>>({});

  // Auto-parse gaps from URL params
  useEffect(() => {
    const text = searchParams.get('text') || '';
    const shouldSuggest = searchParams.get('suggest') === '1';
    if (text) {
      const regex = /\{\{(.+?)\}\}/g;
      const newGaps: GapData[] = [];
      let match;
      while ((match = regex.exec(text)) !== null) {
        newGaps.push({ id: crypto.randomUUID(), word: match[1].trim(), accepted: [], hint: '' });
      }
      if (newGaps.length > 0) setGaps(newGaps);
      else if (shouldSuggest) setTimeout(() => handleAiSuggest(text), 500);
    }
  }, []);

  const hasGapsInText = /\{\{.+?\}\}/.test(textBody);

  const parseGaps = () => {
    const regex = /\{\{(.+?)\}\}/g;
    const newGaps: GapData[] = [];
    let match;
    while ((match = regex.exec(textBody)) !== null) {
      const word = match[1].trim();
      const existing = gaps.find(g => g.word === word);
      newGaps.push(existing || { id: crypto.randomUUID(), word, accepted: [], hint: '' });
    }
    setGaps(newGaps);
  };

  const updateGap = (id: string, field: keyof GapData, value: any) => {
    setGaps(prev => prev.map(g => g.id === id ? { ...g, [field]: value } : g));
  };

  /* ── Audio ─────────────────────────────────────────────────── */
  const handleAudioSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('audio/')) { toast({ title: 'Выберите аудиофайл', variant: 'destructive' }); return; }
    if (file.size > 50 * 1024 * 1024) { toast({ title: 'Макс. 50 МБ', variant: 'destructive' }); return; }
    setAudioFile(file);
    setAudioPreviewUrl(URL.createObjectURL(file));
  };

  const removeAudio = () => { setAudioFile(null); if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl); setAudioPreviewUrl(null); setIsPlaying(false); };

  const togglePlay = () => {
    if (!audioPlayerRef.current) return;
    if (isPlaying) audioPlayerRef.current.pause(); else audioPlayerRef.current.play();
    setIsPlaying(!isPlaying);
  };

  const uploadAudio = async (): Promise<string | null> => {
    if (!audioFile || !user) return null;
    setAudioUploading(true);
    const ext = audioFile.name.split('.').pop() || 'mp3';
    const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from('audio-files').upload(path, audioFile, { contentType: audioFile.type });
    if (error) { toast({ title: 'Ошибка загрузки', description: error.message, variant: 'destructive' }); setAudioUploading(false); return null; }
    const { data: urlData } = supabase.storage.from('audio-files').getPublicUrl(path);
    setAudioUploading(false);
    return urlData.publicUrl;
  };

  /* ── AI ─────────────────────────────────────────────────────── */
  const handleAiSuggest = async (inputText?: string) => {
    const text = inputText || textBody.trim();
    if (!text) { toast({ title: 'Нет текста', variant: 'destructive' }); return; }
    setAiLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('suggest-gaps', { body: { text } });
      if (error) throw error;
      if (data.error) throw new Error(data.error);
      setTitle(data.title || title);
      setInstruction(data.instruction || instruction);
      setTextBody(data.text_with_gaps || text);
      toast({ title: `ИИ предложил ${data.gap_count || '?'} пропусков ✨` });
      setTimeout(() => {
        const regex = /\{\{(.+?)\}\}/g;
        const newGaps: GapData[] = [];
        let match;
        while ((match = regex.exec(data.text_with_gaps || '')) !== null) {
          newGaps.push({ id: crypto.randomUUID(), word: match[1].trim(), accepted: [], hint: '' });
        }
        setGaps(newGaps);
      }, 100);
    } catch (err: any) { toast({ title: 'Ошибка ИИ', description: err.message, variant: 'destructive' }); }
    setAiLoading(false);
  };

  const handleAiAnswers = async () => {
    if (gaps.length === 0) { toast({ title: 'Сначала создайте пропуски', variant: 'destructive' }); return; }
    setAiAnswersLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('suggest-answers', { body: { gaps, text: textBody, instruction } });
      if (error) throw error;
      if (data.error) throw new Error(data.error);
      const answers = data.answers as { index: number; accepted: string[]; hint: string }[];
      setGaps(prev => prev.map((g, i) => {
        const ai = answers.find(a => a.index === i);
        if (!ai) return g;
        return { ...g, accepted: [...new Set([...g.accepted, ...ai.accepted].filter(Boolean))], hint: g.hint || ai.hint };
      }));
      toast({ title: 'ИИ добавил ответы и подсказки ✨' });
    } catch (err: any) { toast({ title: 'Ошибка ИИ', description: err.message, variant: 'destructive' }); }
    setAiAnswersLoading(false);
  };

  /* ── MC helpers ─────────────────────────────────────────────── */
  const addMcQuestion = () => {
    setMcQuestions(prev => [...prev, {
      id: crypto.randomUUID(),
      question: '',
      options: [
        { id: crypto.randomUUID(), text: '', isCorrect: true },
        { id: crypto.randomUUID(), text: '', isCorrect: false },
        { id: crypto.randomUUID(), text: '', isCorrect: false },
      ],
    }]);
  };

  const updateMcQuestion = (qId: string, field: string, value: any) => {
    setMcQuestions(prev => prev.map(q => q.id === qId ? { ...q, [field]: value } : q));
  };

  const updateMcOption = (qId: string, optId: string, field: string, value: any) => {
    setMcQuestions(prev => prev.map(q => {
      if (q.id !== qId) return q;
      return {
        ...q,
        options: q.options.map(o => {
          if (field === 'isCorrect') return { ...o, isCorrect: o.id === optId };
          return o.id === optId ? { ...o, [field]: value } : o;
        }),
      };
    }));
  };

  const addMcOption = (qId: string) => {
    setMcQuestions(prev => prev.map(q => {
      if (q.id !== qId || q.options.length >= 6) return q;
      return { ...q, options: [...q.options, { id: crypto.randomUUID(), text: '', isCorrect: false }] };
    }));
  };

  const removeMcOption = (qId: string, optId: string) => {
    setMcQuestions(prev => prev.map(q => {
      if (q.id !== qId || q.options.length <= 2) return q;
      const filtered = q.options.filter(o => o.id !== optId);
      if (!filtered.some(o => o.isCorrect)) filtered[0].isCorrect = true;
      return { ...q, options: filtered };
    }));
  };

  /* ── Match helpers ──────────────────────────────────────────── */
  const addMatchPair = () => {
    setMatchPairs(prev => [...prev, { id: crypto.randomUUID(), left: '', right: '' }]);
  };

  /* ── Word order helpers ─────────────────────────────────────── */
  const addWordOrderSentence = () => {
    setWordOrderSentences(prev => [...prev, { id: crypto.randomUUID(), correct: '' }]);
  };

  /* ── Save ────────────────────────────────────────────────────── */
  const handleSave = async () => {
    if (!user || !title.trim()) {
      toast({ title: 'Заполните название задания', variant: 'destructive' });
      return;
    }

    // Validate per type
    if ((taskMode === 'fill_gaps' || taskMode === 'listening') && !textBody.trim()) {
      toast({ title: 'Заполните текст задания', variant: 'destructive' }); return;
    }
    if (taskMode === 'listening' && !audioFile) {
      toast({ title: 'Загрузите аудиофайл', variant: 'destructive' }); return;
    }
    if (taskMode === 'multiple_choice' && mcQuestions.length === 0) {
      toast({ title: 'Добавьте хотя бы один вопрос', variant: 'destructive' }); return;
    }
    if (taskMode === 'matching' && matchPairs.length < 2) {
      toast({ title: 'Добавьте минимум 2 пары', variant: 'destructive' }); return;
    }
    if (taskMode === 'word_order' && wordOrderSentences.length === 0) {
      toast({ title: 'Добавьте предложения', variant: 'destructive' }); return;
    }

    setSaving(true);

    let audioUrl: string | null = null;
    if (audioFile) {
      audioUrl = await uploadAudio();
      if (!audioUrl && taskMode === 'listening') { setSaving(false); return; }
    }

    // Build settings_json for non-gap types
    let settingsJson: any = null;
    let wordBankJson: any = null;

    if (taskMode === 'multiple_choice') {
      settingsJson = { questions: mcQuestions };
    } else if (taskMode === 'matching') {
      settingsJson = { pairs: matchPairs };
    } else if (taskMode === 'word_order') {
      settingsJson = { sentences: wordOrderSentences };
    }

    const { data: assignment, error } = await supabase.from('assignments').insert({
      teacher_id: user.id,
      title: title.trim(),
      instruction: instruction.trim() || null,
      text_body: textBody || null,
      task_type: taskMode as any,
      status: 'draft' as const,
      audio_url: audioUrl,
      settings_json: settingsJson,
      word_bank_json: wordBankJson,
    } as any).select().single();

    if (error || !assignment) {
      toast({ title: 'Ошибка сохранения', description: error?.message, variant: 'destructive' });
      setSaving(false);
      return;
    }

    // Insert gaps for fill_gaps / listening
    if (taskMode === 'fill_gaps' || taskMode === 'listening') {
      const currentGaps = (() => {
        const regex = /\{\{(.+?)\}\}/g;
        const result: GapData[] = [];
        let match;
        while ((match = regex.exec(textBody)) !== null) {
          const word = match[1].trim();
          const existing = gaps.find(g => g.word === word);
          result.push(existing || { id: crypto.randomUUID(), word, accepted: [], hint: '' });
        }
        return result;
      })();

      if (currentGaps.length > 0) {
        const gapInserts = currentGaps.map((g, i) => ({
          assignment_id: (assignment as any).id,
          gap_order: i + 1,
          correct_answer: g.word,
          accepted_answers: g.accepted.length > 0 ? g.accepted : [],
          hint_text: g.hint || null,
          check_mode: 'case_insensitive',
          placeholder_text: `Пропуск ${i + 1}`,
        }));
        await supabase.from('gaps').insert(gapInserts);
      }
    }

    // For MC/matching/word_order, we store in settings_json, also create "gaps" for scoring
    if (taskMode === 'multiple_choice') {
      const gapInserts = mcQuestions.map((q, i) => ({
        assignment_id: (assignment as any).id,
        gap_order: i + 1,
        correct_answer: q.options.find(o => o.isCorrect)?.text || '',
        accepted_answers: [],
        hint_text: null,
        check_mode: 'exact',
        placeholder_text: q.question,
      }));
      await supabase.from('gaps').insert(gapInserts);
    }

    if (taskMode === 'matching') {
      const gapInserts = matchPairs.map((p, i) => ({
        assignment_id: (assignment as any).id,
        gap_order: i + 1,
        correct_answer: p.right,
        accepted_answers: [],
        hint_text: null,
        check_mode: 'exact',
        placeholder_text: p.left,
      }));
      await supabase.from('gaps').insert(gapInserts);
    }

    if (taskMode === 'word_order') {
      const gapInserts = wordOrderSentences.map((s, i) => ({
        assignment_id: (assignment as any).id,
        gap_order: i + 1,
        correct_answer: s.correct,
        accepted_answers: [],
        hint_text: null,
        check_mode: 'exact',
        placeholder_text: `Предложение ${i + 1}`,
      }));
      await supabase.from('gaps').insert(gapInserts);
    }

    toast({ title: 'Задание создано! ✨' });
    navigate('/assignments');
    setSaving(false);
  };

  /* ── Interactive preview ────────────────────────────────────── */
  const resetPreview = () => {
    setPreviewAnswers({});
    setPreviewResults(null);
    setPreviewMcAnswers({});
    setPreviewMatchAnswers({});
    setPreviewWordOrder({});
  };

  const checkPreview = () => {
    if (taskMode === 'fill_gaps' || taskMode === 'listening') {
      const results: Record<string, boolean> = {};
      gaps.forEach(g => {
        const ans = (previewAnswers[g.id] || '').trim().toLowerCase();
        const correct = g.word.toLowerCase();
        const accepted = g.accepted.map(a => a.toLowerCase());
        results[g.id] = ans === correct || accepted.includes(ans);
      });
      setPreviewResults(results);
    }
    // MC and others check inline
  };

  const enterPreview = () => {
    if (taskMode === 'fill_gaps' || taskMode === 'listening') parseGaps();
    resetPreview();
    setPreview(true);
  };

  /* ── Render ─────────────────────────────────────────────────── */
  const renderInteractiveText = () => {
    if (!textBody) return null;
    const parts = textBody.split(/\{\{(.+?)\}\}/g);
    let gapIdx = 0;
    return parts.map((part, i) => {
      if (i % 2 === 0) return <span key={i}>{part}</span>;
      const gap = gaps[gapIdx];
      gapIdx++;
      if (!gap) return <span key={i}>[?]</span>;
      const isChecked = previewResults !== null;
      const isCorrect = previewResults?.[gap.id];
      return (
        <span key={i} className="inline-flex items-center mx-1 my-1 align-baseline">
          <input
            className={`w-28 sm:w-32 h-9 text-center text-sm font-semibold rounded-xl border-2 outline-none transition-all px-2 ${
              isChecked
                ? isCorrect
                  ? 'border-success bg-success/10 text-foreground'
                  : 'border-destructive bg-destructive/10 text-foreground'
                : previewAnswers[gap.id]?.trim()
                  ? 'border-primary bg-primary/5 text-foreground'
                  : 'border-border bg-card text-foreground'
            }`}
            value={previewAnswers[gap.id] || ''}
            onChange={e => { setPreviewResults(null); setPreviewAnswers(prev => ({ ...prev, [gap.id]: e.target.value })); }}
            placeholder={gap.hint || `${gapIdx}`}
            disabled={isChecked}
          />
          {isChecked && !isCorrect && (
            <span className="text-xs text-success ml-1.5 font-bold">{gap.word}</span>
          )}
        </span>
      );
    });
  };

  const renderMcPreview = () => (
    <div className="space-y-6">
      {mcQuestions.map((q, qi) => {
        const selected = previewMcAnswers[q.id];
        const isChecked = previewResults !== null;
        return (
          <Card key={q.id} className="shadow-card border-0">
            <CardContent className="pt-5 pb-4">
              <p className="font-display font-bold text-foreground mb-3">
                <span className="text-primary mr-2">{qi + 1}.</span>
                {q.question || 'Вопрос без текста'}
              </p>
              <div className="space-y-2">
                {q.options.map(opt => {
                  const isSelected = selected === opt.id;
                  let cls = 'border-border bg-card hover:border-primary/40';
                  if (isChecked && opt.isCorrect) cls = 'border-success bg-success/10';
                  else if (isChecked && isSelected && !opt.isCorrect) cls = 'border-destructive bg-destructive/10';
                  else if (isSelected) cls = 'border-primary bg-primary/5';
                  return (
                    <button
                      key={opt.id}
                      onClick={() => { if (!isChecked) { setPreviewResults(null); setPreviewMcAnswers(prev => ({ ...prev, [q.id]: opt.id })); } }}
                      className={`w-full text-left p-3 rounded-xl border-2 transition-all ${cls}`}
                    >
                      <span className="text-sm font-medium text-foreground">{opt.text || '...'}</span>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );

  const renderMatchPreview = () => {
    const shuffledRight = [...matchPairs].sort(() => Math.random() - 0.5);
    return (
      <div className="space-y-3">
        {matchPairs.map((pair, i) => (
          <div key={pair.id} className="flex items-center gap-3">
            <div className="flex-1 p-3 rounded-xl bg-primary/5 border-2 border-primary/20 text-sm font-medium text-foreground">
              {pair.left || '...'}
            </div>
            <ArrowLeftRight className="w-4 h-4 text-muted-foreground shrink-0" />
            <select
              className="flex-1 p-3 rounded-xl border-2 border-border bg-card text-sm font-medium text-foreground"
              value={previewMatchAnswers[pair.id] || ''}
              onChange={e => setPreviewMatchAnswers(prev => ({ ...prev, [pair.id]: e.target.value }))}
            >
              <option value="">Выберите...</option>
              {shuffledRight.map(p => (
                <option key={p.id} value={p.right}>{p.right}</option>
              ))}
            </select>
          </div>
        ))}
      </div>
    );
  };

  const renderWordOrderPreview = () => (
    <div className="space-y-6">
      {wordOrderSentences.map((s, i) => {
        const words = s.correct.split(/\s+/).filter(Boolean);
        const shuffled = [...words].sort(() => Math.random() - 0.5);
        const current = previewWordOrder[s.id] || [];
        const remaining = shuffled.filter(w => {
          const usedCount = current.filter(c => c === w).length;
          const totalCount = shuffled.filter(sw => sw === w).length;
          return usedCount < totalCount;
        });
        return (
          <Card key={s.id} className="shadow-card border-0">
            <CardContent className="pt-5 pb-4">
              <p className="text-xs text-muted-foreground mb-2 font-display font-semibold">Предложение {i + 1}</p>
              {/* Current answer */}
              <div className="min-h-[44px] p-3 rounded-xl border-2 border-dashed border-primary/30 bg-primary/5 mb-3 flex flex-wrap gap-2">
                {current.length === 0 && <span className="text-muted-foreground text-sm">Нажмите на слова ниже...</span>}
                {current.map((w, wi) => (
                  <button
                    key={wi}
                    onClick={() => setPreviewWordOrder(prev => {
                      const arr = [...(prev[s.id] || [])];
                      arr.splice(wi, 1);
                      return { ...prev, [s.id]: arr };
                    })}
                    className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-80 transition-opacity"
                  >
                    {w}
                  </button>
                ))}
              </div>
              {/* Word bank */}
              <div className="flex flex-wrap gap-2">
                {remaining.map((w, wi) => (
                  <button
                    key={`${w}-${wi}`}
                    onClick={() => setPreviewWordOrder(prev => ({ ...prev, [s.id]: [...(prev[s.id] || []), w] }))}
                    className="px-3 py-1.5 rounded-lg bg-muted text-foreground text-sm font-medium hover:bg-muted/70 transition-colors"
                  >
                    {w}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );

  const canPreview = (taskMode === 'fill_gaps' || taskMode === 'listening') ? hasGapsInText
    : taskMode === 'multiple_choice' ? mcQuestions.length > 0
    : taskMode === 'matching' ? matchPairs.length >= 2
    : taskMode === 'word_order' ? wordOrderSentences.length > 0
    : false;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card sticky top-0 z-20">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <h1 className="text-lg font-display font-bold text-foreground">
              {preview ? '👁 Предпросмотр' : '✏️ Конструктор'}
            </h1>
          </div>
          <div className="flex gap-2">
            {canPreview && (
              <Button
                variant={preview ? 'default' : 'outline'}
                size="sm"
                onClick={() => { if (preview) { setPreview(false); resetPreview(); } else enterPreview(); }}
              >
                {preview ? <><EyeOff className="w-4 h-4 mr-1" /> Редактор</> : <><Eye className="w-4 h-4 mr-1" /> Как у ученика</>}
              </Button>
            )}
            {!preview && (
              <Button variant="hero" size="sm" onClick={handleSave} disabled={saving || audioUploading}>
                <Save className="w-4 h-4 mr-1" />
                {saving ? 'Сохраняю...' : 'Сохранить'}
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-3xl">
        {preview ? (
          /* ─── PREVIEW MODE ───────────────────────────────────── */
          <div className="space-y-6">
            {audioPreviewUrl && (
              <Card className="shadow-card border-0 overflow-hidden">
                <div className="gradient-warm p-1" />
                <CardContent className="pt-5 pb-4">
                  <div className="flex items-center gap-3">
                    <Headphones className="w-5 h-5 text-accent" />
                    <span className="font-display font-semibold text-foreground text-sm">Прослушайте аудио</span>
                  </div>
                  <audio controls src={audioPreviewUrl} className="w-full mt-3 h-10" />
                </CardContent>
              </Card>
            )}

            <Card className="shadow-card border-0">
              <CardContent className="pt-6 pb-5">
                <h2 className="text-xl font-display font-bold text-foreground mb-1">{title || 'Без названия'}</h2>
                {instruction && <p className="text-muted-foreground mb-4 italic text-sm">{instruction}</p>}

                {(taskMode === 'fill_gaps' || taskMode === 'listening') && (
                  <div className="text-foreground leading-loose text-lg whitespace-pre-wrap">
                    {renderInteractiveText()}
                  </div>
                )}

                {taskMode === 'multiple_choice' && renderMcPreview()}
                {taskMode === 'matching' && renderMatchPreview()}
                {taskMode === 'word_order' && renderWordOrderPreview()}
              </CardContent>
            </Card>

            {(taskMode === 'fill_gaps' || taskMode === 'listening') && gaps.length > 0 && !previewResults && (
              <Button variant="hero" size="lg" className="w-full" onClick={checkPreview}>
                Проверить ответы
              </Button>
            )}
            {previewResults && (
              <Button variant="outline" className="w-full" onClick={resetPreview}>
                Попробовать снова
              </Button>
            )}
          </div>
        ) : (
          /* ─── EDITOR MODE ────────────────────────────────────── */
          <div className="space-y-6">
            {/* Task type selector */}
            <div>
              <Label className="font-display font-semibold text-sm mb-3 block">Тип задания</Label>
              <div className="grid grid-cols-5 gap-2">
                {TASK_TYPES.map(t => (
                  <button
                    key={t.mode}
                    onClick={() => setTaskMode(t.mode)}
                    className={`flex flex-col items-center gap-2 p-3 rounded-2xl border-2 transition-all ${
                      taskMode === t.mode
                        ? 'border-primary bg-primary/5 shadow-card'
                        : 'border-border bg-card hover:border-primary/30'
                    }`}
                  >
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                      taskMode === t.mode ? t.gradient : 'bg-muted'
                    }`}>
                      <t.icon className={`w-4 h-4 ${taskMode === t.mode ? 'text-primary-foreground' : 'text-muted-foreground'}`} />
                    </div>
                    <div className="text-center">
                      <p className="font-display font-bold text-foreground text-xs leading-tight">{t.label}</p>
                      <p className="text-[10px] text-muted-foreground leading-tight mt-0.5">{t.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Audio upload for listening */}
            {taskMode === 'listening' && (
              <Card className="shadow-card border-0 border-l-4 border-l-accent">
                <CardContent className="pt-5 pb-4">
                  <input ref={audioInputRef} type="file" accept="audio/*" className="hidden" onChange={handleAudioSelect} />
                  {!audioFile ? (
                    <button onClick={() => audioInputRef.current?.click()} className="flex items-center gap-3 w-full text-left">
                      <div className="w-12 h-12 rounded-xl gradient-warm flex items-center justify-center shrink-0">
                        <Upload className="w-6 h-6 text-primary-foreground" />
                      </div>
                      <div>
                        <p className="font-display font-semibold text-foreground">Загрузите аудио</p>
                        <p className="text-sm text-muted-foreground">MP3, WAV, OGG, M4A — до 50 МБ</p>
                      </div>
                    </button>
                  ) : (
                    <div className="flex items-center gap-3">
                      <button onClick={togglePlay} className="w-10 h-10 rounded-xl gradient-warm flex items-center justify-center shrink-0">
                        {isPlaying ? <Pause className="w-5 h-5 text-primary-foreground" /> : <Play className="w-5 h-5 text-primary-foreground ml-0.5" />}
                      </button>
                      <p className="flex-1 text-sm font-medium text-foreground truncate">{audioFile.name}</p>
                      <Button variant="ghost" size="icon" onClick={removeAudio}><X className="w-4 h-4" /></Button>
                      <audio ref={audioPlayerRef} src={audioPreviewUrl || undefined} onEnded={() => setIsPlaying(false)} className="hidden" />
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Title & instruction — always */}
            <div className="space-y-2">
              <Label className="font-display font-semibold">Название</Label>
              <Input placeholder="Например: Present Simple — пропуски" value={title} onChange={e => setTitle(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label className="font-display font-semibold">Инструкция для ученика</Label>
              <Input placeholder="Fill in the gaps / Choose the correct answer" value={instruction} onChange={e => setInstruction(e.target.value)} />
            </div>

            {/* ─── Fill gaps / Listening editor ──────────────── */}
            {(taskMode === 'fill_gaps' || taskMode === 'listening') && (
              <>
                {/* AI suggest */}
                <Card className="shadow-card border-0 border-l-4 border-l-primary">
                  <CardContent className="pt-4 pb-3">
                    <button onClick={() => handleAiSuggest()} disabled={aiLoading} className="flex items-center gap-3 w-full text-left">
                      <div className="w-10 h-10 rounded-xl gradient-hero flex items-center justify-center shrink-0">
                        {aiLoading ? <Loader2 className="w-5 h-5 text-primary-foreground animate-spin" /> : <Sparkles className="w-5 h-5 text-primary-foreground" />}
                      </div>
                      <div>
                        <p className="font-display font-semibold text-foreground text-sm">{aiLoading ? 'ИИ анализирует...' : 'Создать пропуски с ИИ'}</p>
                        <p className="text-xs text-muted-foreground">Вставьте текст ниже — ИИ предложит пропуски</p>
                      </div>
                    </button>
                  </CardContent>
                </Card>

                <div className="space-y-2">
                  <Label className="font-display font-semibold">
                    {taskMode === 'listening' ? 'Транскрипт аудио' : 'Текст задания'}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Оберните слова в {'{{двойные скобки}}'} для пропусков
                  </p>
                  <Textarea
                    placeholder="She {{goes}} to school every day."
                    value={textBody}
                    onChange={e => setTextBody(e.target.value)}
                    className="min-h-[180px] font-mono text-sm"
                  />
                </div>

                {textBody.trim() && !hasGapsInText && (
                  <Button variant="hero" onClick={() => handleAiSuggest(textBody)} disabled={aiLoading} className="w-full">
                    {aiLoading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Анализ...</> : <><Sparkles className="w-4 h-4 mr-2" /> Предложить пропуски</>}
                  </Button>
                )}

                {hasGapsInText && (
                  <Button variant="outline" onClick={parseGaps} className="w-full">
                    <Plus className="w-4 h-4 mr-2" /> Обнаружить пропуски
                  </Button>
                )}

                {gaps.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display font-semibold text-foreground text-sm">Пропуски ({gaps.length})</h3>
                      <Button variant="outline" size="sm" onClick={handleAiAnswers} disabled={aiAnswersLoading}>
                        {aiAnswersLoading ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" /> Генерация</> : <><Wand2 className="w-3 h-3 mr-1" /> ИИ-ответы</>}
                      </Button>
                    </div>
                    {gaps.map((g, i) => (
                      <Card key={g.id} className="shadow-card border-0">
                        <CardContent className="pt-3 pb-3">
                          <div className="flex items-start gap-3">
                            <span className="w-7 h-7 rounded-full gradient-primary flex items-center justify-center text-xs font-bold text-primary-foreground shrink-0 mt-0.5">{i + 1}</span>
                            <div className="flex-1 space-y-2">
                              <div className="flex items-center gap-2">
                                <span className="font-display font-bold text-foreground text-sm">{g.word}</span>
                                <span className="text-xs text-muted-foreground">(ответ)</span>
                              </div>
                              <Input placeholder="Альтернативные ответы (через запятую)" value={g.accepted.join(', ')} onChange={e => updateGap(g.id, 'accepted', e.target.value.split(',').map(s => s.trim()).filter(Boolean))} className="text-sm h-8" />
                              <Input placeholder="Подсказка" value={g.hint} onChange={e => updateGap(g.id, 'hint', e.target.value)} className="text-sm h-8" />
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ─── Multiple choice editor ────────────────────── */}
            {taskMode === 'multiple_choice' && (
              <div className="space-y-4">
                {mcQuestions.map((q, qi) => (
                  <Card key={q.id} className="shadow-card border-0">
                    <CardContent className="pt-4 pb-3">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-display font-bold text-primary">Вопрос {qi + 1}</span>
                        <Button variant="ghost" size="icon" className="w-7 h-7" onClick={() => setMcQuestions(prev => prev.filter(x => x.id !== q.id))}>
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                      <Input
                        placeholder="Текст вопроса"
                        value={q.question}
                        onChange={e => updateMcQuestion(q.id, 'question', e.target.value)}
                        className="mb-3 font-semibold"
                      />
                      <div className="space-y-2">
                        {q.options.map(opt => (
                          <div key={opt.id} className="flex items-center gap-2">
                            <button
                              onClick={() => updateMcOption(q.id, opt.id, 'isCorrect', true)}
                              className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                                opt.isCorrect ? 'border-success bg-success text-primary-foreground' : 'border-border'
                              }`}
                            >
                              {opt.isCorrect && <span className="text-xs">✓</span>}
                            </button>
                            <Input
                              placeholder="Вариант ответа"
                              value={opt.text}
                              onChange={e => updateMcOption(q.id, opt.id, 'text', e.target.value)}
                              className="text-sm h-8 flex-1"
                            />
                            <Button variant="ghost" size="icon" className="w-7 h-7 shrink-0" onClick={() => removeMcOption(q.id, opt.id)}>
                              <X className="w-3 h-3" />
                            </Button>
                          </div>
                        ))}
                      </div>
                      {q.options.length < 6 && (
                        <Button variant="ghost" size="sm" className="mt-2 text-xs" onClick={() => addMcOption(q.id)}>
                          <Plus className="w-3 h-3 mr-1" /> Вариант
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                ))}
                <Button variant="outline" onClick={addMcQuestion} className="w-full">
                  <Plus className="w-4 h-4 mr-2" /> Добавить вопрос
                </Button>
              </div>
            )}

            {/* ─── Matching editor ────────────────────────────── */}
            {taskMode === 'matching' && (
              <div className="space-y-3">
                <Label className="font-display font-semibold text-sm">Пары для соединения</Label>
                {matchPairs.map((pair, i) => (
                  <div key={pair.id} className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full gradient-warm flex items-center justify-center text-xs font-bold text-primary-foreground shrink-0">{i + 1}</span>
                    <Input
                      placeholder="Левая часть"
                      value={pair.left}
                      onChange={e => setMatchPairs(prev => prev.map(p => p.id === pair.id ? { ...p, left: e.target.value } : p))}
                      className="flex-1 text-sm h-9"
                    />
                    <ArrowLeftRight className="w-4 h-4 text-muted-foreground shrink-0" />
                    <Input
                      placeholder="Правая часть"
                      value={pair.right}
                      onChange={e => setMatchPairs(prev => prev.map(p => p.id === pair.id ? { ...p, right: e.target.value } : p))}
                      className="flex-1 text-sm h-9"
                    />
                    <Button variant="ghost" size="icon" className="w-7 h-7 shrink-0" onClick={() => setMatchPairs(prev => prev.filter(p => p.id !== pair.id))}>
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </div>
                ))}
                <Button variant="outline" onClick={addMatchPair} className="w-full">
                  <Plus className="w-4 h-4 mr-2" /> Добавить пару
                </Button>
              </div>
            )}

            {/* ─── Word order editor ──────────────────────────── */}
            {taskMode === 'word_order' && (
              <div className="space-y-3">
                <Label className="font-display font-semibold text-sm">Предложения (в правильном порядке)</Label>
                <p className="text-xs text-muted-foreground">Введите предложение — ученик увидит слова в случайном порядке</p>
                {wordOrderSentences.map((s, i) => (
                  <div key={s.id} className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full gradient-hero flex items-center justify-center text-xs font-bold text-primary-foreground shrink-0">{i + 1}</span>
                    <Input
                      placeholder="The cat sits on the mat"
                      value={s.correct}
                      onChange={e => setWordOrderSentences(prev => prev.map(x => x.id === s.id ? { ...x, correct: e.target.value } : x))}
                      className="flex-1 text-sm h-9"
                    />
                    <Button variant="ghost" size="icon" className="w-7 h-7 shrink-0" onClick={() => setWordOrderSentences(prev => prev.filter(x => x.id !== s.id))}>
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </div>
                ))}
                <Button variant="outline" onClick={addWordOrderSentence} className="w-full">
                  <Plus className="w-4 h-4 mr-2" /> Добавить предложение
                </Button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
