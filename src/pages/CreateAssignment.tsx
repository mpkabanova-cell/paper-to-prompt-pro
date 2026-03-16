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
  ArrowLeft, Plus, Eye, Sparkles, Loader2, Save,
  Headphones, FileText, Upload, X, Play, Pause, Volume2, Wand2
} from 'lucide-react';

interface GapData {
  id: string;
  word: string;
  accepted: string[];
  hint: string;
}

type TaskMode = 'fill_gaps' | 'listening';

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
  const [showAiInput, setShowAiInput] = useState(false);
  const [aiInputText, setAiInputText] = useState('');
  const [aiAnswersLoading, setAiAnswersLoading] = useState(false);

  // Audio state
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [audioUploading, setAudioUploading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  // Auto-parse gaps from URL params
  useEffect(() => {
    const text = searchParams.get('text') || '';
    const shouldSuggest = searchParams.get('suggest') === '1';
    if (text) {
      const regex = /\{\{(.+?)\}\}/g;
      const newGaps: GapData[] = [];
      let match;
      while ((match = regex.exec(text)) !== null) {
        const word = match[1].trim();
        newGaps.push({ id: crypto.randomUUID(), word, accepted: [], hint: '' });
      }
      if (newGaps.length > 0) {
        setGaps(newGaps);
      } else if (shouldSuggest) {
        setTimeout(() => handleAiSuggest(text), 500);
      }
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

  const renderPreview = () => {
    let idx = 0;
    return textBody.replace(/\{\{(.+?)\}\}/g, () => {
      idx++;
      return `[____${idx}____]`;
    });
  };

  // Audio handlers
  const handleAudioSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      toast({ title: 'Выберите аудиофайл', description: 'MP3, WAV, OGG или M4A', variant: 'destructive' });
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      toast({ title: 'Файл слишком большой', description: 'Максимум 50 МБ', variant: 'destructive' });
      return;
    }
    setAudioFile(file);
    setAudioPreviewUrl(URL.createObjectURL(file));
  };

  const removeAudio = () => {
    setAudioFile(null);
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioPreviewUrl(null);
    setIsPlaying(false);
  };

  const togglePlay = () => {
    if (!audioPlayerRef.current) return;
    if (isPlaying) {
      audioPlayerRef.current.pause();
    } else {
      audioPlayerRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const uploadAudio = async (): Promise<string | null> => {
    if (!audioFile || !user) return null;
    setAudioUploading(true);
    const ext = audioFile.name.split('.').pop() || 'mp3';
    const path = `${user.id}/${crypto.randomUUID()}.${ext}`;

    const { error } = await supabase.storage
      .from('audio-files')
      .upload(path, audioFile, { contentType: audioFile.type });

    if (error) {
      toast({ title: 'Ошибка загрузки аудио', description: error.message, variant: 'destructive' });
      setAudioUploading(false);
      return null;
    }

    const { data: urlData } = supabase.storage.from('audio-files').getPublicUrl(path);
    setAudioUploading(false);
    return urlData.publicUrl;
  };

  const handleAiSuggest = async (inputText?: string) => {
    const text = inputText || aiInputText.trim() || textBody.trim();
    if (!text) {
      toast({ title: 'Нет текста для анализа', variant: 'destructive' });
      return;
    }
    setAiLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('suggest-gaps', {
        body: { text },
      });
      if (error) throw error;
      if (data.error) throw new Error(data.error);

      setTitle(data.title || title);
      setInstruction(data.instruction || instruction);
      setTextBody(data.text_with_gaps || text);
      setShowAiInput(false);
      toast({ title: `ИИ предложил ${data.gap_count || '?'} пропусков ✨` });

      setTimeout(() => {
        const regex = /\{\{(.+?)\}\}/g;
        const newGaps: GapData[] = [];
        let match;
        const resultText = data.text_with_gaps || '';
        while ((match = regex.exec(resultText)) !== null) {
          const word = match[1].trim();
          newGaps.push({ id: crypto.randomUUID(), word, accepted: [], hint: '' });
        }
        setGaps(newGaps);
      }, 100);
    } catch (err: any) {
      toast({ title: 'Ошибка ИИ', description: err.message, variant: 'destructive' });
    }
    setAiLoading(false);
  };

  const handleAiAnswers = async () => {
    if (gaps.length === 0) {
      toast({ title: 'Сначала создайте пропуски', variant: 'destructive' });
      return;
    }
    setAiAnswersLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('suggest-answers', {
        body: { gaps, text: textBody, instruction },
      });
      if (error) throw error;
      if (data.error) throw new Error(data.error);

      const answers = data.answers as { index: number; accepted: string[]; hint: string }[];
      setGaps(prev => prev.map((g, i) => {
        const ai = answers.find(a => a.index === i);
        if (!ai) return g;
        return {
          ...g,
          accepted: [...new Set([...g.accepted, ...ai.accepted].filter(Boolean))],
          hint: g.hint || ai.hint,
        };
      }));
      toast({ title: `ИИ добавил ответы и подсказки ✨` });
    } catch (err: any) {
      toast({ title: 'Ошибка ИИ', description: err.message, variant: 'destructive' });
    }
    setAiAnswersLoading(false);
  };

  const handleSave = async () => {
    if (!user || !title.trim() || !textBody.trim()) {
      toast({ title: 'Заполните название и текст задания', variant: 'destructive' });
      return;
    }

    if (taskMode === 'listening' && !audioFile) {
      toast({ title: 'Загрузите аудиофайл для задания на аудирование', variant: 'destructive' });
      return;
    }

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

    if (currentGaps.length === 0) {
      toast({ title: 'Добавьте пропуски', description: 'Оберните слова в {{двойные скобки}} или используйте ИИ', variant: 'destructive' });
      return;
    }

    setSaving(true);

    // Upload audio if present
    let audioUrl: string | null = null;
    if (audioFile) {
      audioUrl = await uploadAudio();
      if (!audioUrl && taskMode === 'listening') {
        setSaving(false);
        return;
      }
    }

    const { data: assignment, error } = await supabase.from('assignments').insert({
      teacher_id: user.id,
      title: title.trim(),
      instruction: instruction.trim() || null,
      text_body: textBody,
      task_type: taskMode as any,
      status: 'draft' as const,
      audio_url: audioUrl,
    } as any).select().single();

    if (error || !assignment) {
      toast({ title: 'Ошибка сохранения', description: error?.message, variant: 'destructive' });
      setSaving(false);
      return;
    }

    const gapInserts = currentGaps.map((g, i) => ({
      assignment_id: (assignment as any).id,
      gap_order: i + 1,
      correct_answer: g.word,
      accepted_answers: g.accepted.length > 0 ? g.accepted : [],
      hint_text: g.hint || null,
      check_mode: 'case_insensitive',
      placeholder_text: `Пропуск ${i + 1}`,
    }));

    const { error: gapError } = await supabase.from('gaps').insert(gapInserts);
    if (gapError) {
      toast({ title: 'Ошибка создания пропусков', description: gapError.message, variant: 'destructive' });
    } else {
      toast({ title: 'Задание создано! ✨' });
      navigate('/assignments');
    }
    setSaving(false);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <h1 className="text-xl font-display font-bold text-foreground">Новое задание</h1>
          </div>
          <div className="flex gap-2">
            {hasGapsInText && (
              <Button variant="outline" size="sm" onClick={() => { parseGaps(); setPreview(!preview); }}>
                <Eye className="w-4 h-4 mr-1" /> {preview ? 'Редактор' : 'Предпросмотр'}
              </Button>
            )}
            <Button variant="hero" size="sm" onClick={handleSave} disabled={saving || audioUploading}>
              <Save className="w-4 h-4 mr-1" />
              {saving ? 'Сохранение...' : 'Сохранить'}
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-3xl">
        {preview ? (
          <div className="space-y-4">
            {audioPreviewUrl && (
              <Card className="shadow-card border-0">
                <CardContent className="pt-5 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl gradient-warm flex items-center justify-center shrink-0">
                      <Headphones className="w-5 h-5 text-primary-foreground" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-display font-semibold text-foreground">Прослушайте аудио</p>
                      <audio controls src={audioPreviewUrl} className="w-full mt-2 h-10" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
            <Card className="shadow-card border-0">
              <CardContent className="pt-6">
                <h2 className="text-xl font-display font-bold text-foreground mb-2">{title || 'Без названия'}</h2>
                {instruction && <p className="text-muted-foreground mb-4 italic">{instruction}</p>}
                <div className="text-foreground leading-relaxed whitespace-pre-wrap text-lg">
                  {renderPreview()}
                </div>
              </CardContent>
            </Card>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Task type selector */}
            <div className="flex gap-2">
              <button
                onClick={() => setTaskMode('fill_gaps')}
                className={`flex-1 flex items-center gap-3 p-4 rounded-2xl border-2 transition-all ${
                  taskMode === 'fill_gaps'
                    ? 'border-primary bg-primary/5 shadow-card'
                    : 'border-border bg-card hover:border-primary/30'
                }`}
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  taskMode === 'fill_gaps' ? 'gradient-primary' : 'bg-muted'
                }`}>
                  <FileText className={`w-5 h-5 ${taskMode === 'fill_gaps' ? 'text-primary-foreground' : 'text-muted-foreground'}`} />
                </div>
                <div className="text-left">
                  <p className="font-display font-semibold text-foreground text-sm">Текст с пропусками</p>
                  <p className="text-xs text-muted-foreground">Чтение и грамматика</p>
                </div>
              </button>
              <button
                onClick={() => setTaskMode('listening')}
                className={`flex-1 flex items-center gap-3 p-4 rounded-2xl border-2 transition-all ${
                  taskMode === 'listening'
                    ? 'border-primary bg-primary/5 shadow-card'
                    : 'border-border bg-card hover:border-primary/30'
                }`}
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  taskMode === 'listening' ? 'gradient-warm' : 'bg-muted'
                }`}>
                  <Headphones className={`w-5 h-5 ${taskMode === 'listening' ? 'text-primary-foreground' : 'text-muted-foreground'}`} />
                </div>
                <div className="text-left">
                  <p className="font-display font-semibold text-foreground text-sm">Аудирование</p>
                  <p className="text-xs text-muted-foreground">Слушай и заполняй</p>
                </div>
              </button>
            </div>

            {/* Audio upload section */}
            {taskMode === 'listening' && (
              <Card className="shadow-card border-0 border-l-4 border-l-accent">
                <CardContent className="pt-5 pb-4">
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={handleAudioSelect}
                  />
                  {!audioFile ? (
                    <button
                      onClick={() => audioInputRef.current?.click()}
                      className="flex items-center gap-3 w-full text-left"
                    >
                      <div className="w-12 h-12 rounded-xl gradient-warm flex items-center justify-center shrink-0">
                        <Upload className="w-6 h-6 text-primary-foreground" />
                      </div>
                      <div className="flex-1">
                        <p className="font-display font-semibold text-foreground">Загрузите аудиофайл</p>
                        <p className="text-sm text-muted-foreground">MP3, WAV, OGG, M4A — до 50 МБ</p>
                      </div>
                    </button>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={togglePlay}
                          className="w-12 h-12 rounded-xl gradient-warm flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity"
                        >
                          {isPlaying ? (
                            <Pause className="w-6 h-6 text-primary-foreground" />
                          ) : (
                            <Play className="w-6 h-6 text-primary-foreground ml-0.5" />
                          )}
                        </button>
                        <div className="flex-1 min-w-0">
                          <p className="font-display font-semibold text-foreground text-sm truncate">
                            {audioFile.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {(audioFile.size / 1024 / 1024).toFixed(1)} МБ
                          </p>
                        </div>
                        <Button variant="ghost" size="icon" onClick={removeAudio} className="shrink-0">
                          <X className="w-4 h-4" />
                        </Button>
                      </div>
                      <audio
                        ref={audioPlayerRef}
                        src={audioPreviewUrl || undefined}
                        onEnded={() => setIsPlaying(false)}
                        className="w-full h-10"
                        controls
                      />
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* AI Suggest Block */}
            <Card className="shadow-card border-0 border-l-4 border-l-primary">
              <CardContent className="pt-5 pb-4">
                {showAiInput ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 mb-2">
                      <Sparkles className="w-5 h-5 text-primary" />
                      <h3 className="font-display font-semibold text-foreground">ИИ-генерация пропусков</h3>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {taskMode === 'listening'
                        ? 'Вставьте транскрипт аудио — ИИ предложит какие слова скрыть для аудирования'
                        : 'Вставьте английский текст, и ИИ предложит какие слова скрыть'}
                    </p>
                    <Textarea
                      placeholder="She goes to school every day. They are playing football now."
                      value={aiInputText}
                      onChange={e => setAiInputText(e.target.value)}
                      className="min-h-[120px]"
                    />
                    <div className="flex gap-2">
                      <Button variant="hero" onClick={() => handleAiSuggest()} disabled={aiLoading} className="flex-1">
                        {aiLoading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Анализ...</> : <><Sparkles className="w-4 h-4 mr-2" /> Предложить пропуски</>}
                      </Button>
                      <Button variant="ghost" onClick={() => setShowAiInput(false)}>Отмена</Button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowAiInput(true)}
                    className="flex items-center gap-3 w-full text-left"
                  >
                    <div className="w-10 h-10 rounded-xl gradient-hero flex items-center justify-center shrink-0">
                      <Sparkles className="w-5 h-5 text-primary-foreground" />
                    </div>
                    <div>
                      <p className="font-display font-semibold text-foreground">
                        {taskMode === 'listening' ? 'ИИ подберёт пропуски из транскрипта' : 'Создать с помощью ИИ'}
                      </p>
                      <p className="text-sm text-muted-foreground">Вставьте текст — ИИ предложит пропуски</p>
                    </div>
                  </button>
                )}
              </CardContent>
            </Card>

            <div className="space-y-2">
              <Label className="font-display font-semibold">Название задания</Label>
              <Input placeholder="Present Simple: заполни пропуски" value={title} onChange={e => setTitle(e.target.value)} />
            </div>

            <div className="space-y-2">
              <Label className="font-display font-semibold">Инструкция для ученика</Label>
              <Input
                placeholder={taskMode === 'listening'
                  ? 'Listen to the audio and fill in the missing words'
                  : 'Fill in the gaps with the correct form of the verb'}
                value={instruction}
                onChange={e => setInstruction(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label className="font-display font-semibold">
                {taskMode === 'listening' ? 'Транскрипт (текст аудио с пропусками)' : 'Текст задания'}
              </Label>
              <p className="text-sm text-muted-foreground">
                {taskMode === 'listening'
                  ? 'Напишите текст аудио и оберните слова для пропусков в {{двойные скобки}}'
                  : <>Оберните слова-ответы в {"{{двойные скобки}}"}, чтобы создать пропуски</>}
              </p>
              <Textarea
                placeholder={taskMode === 'listening'
                  ? `The weather is {{beautiful}} today.\nI can {{hear}} the birds singing.\nLet's go for a {{walk}} in the park.`
                  : `She {{goes}} to school every day.\nThey {{are}} playing football now.`}
                value={textBody}
                onChange={e => setTextBody(e.target.value)}
                className="min-h-[200px] font-mono text-sm"
              />
            </div>

            {/* Action buttons */}
            {textBody.trim() && !hasGapsInText && (
              <Button variant="hero" onClick={() => handleAiSuggest(textBody)} disabled={aiLoading} className="w-full">
                {aiLoading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> ИИ анализирует текст...</> : <><Sparkles className="w-4 h-4 mr-2" /> Предложить пропуски с ИИ</>}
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
                  <h3 className="font-display font-semibold text-foreground">Найденные пропуски ({gaps.length})</h3>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleAiAnswers}
                    disabled={aiAnswersLoading}
                  >
                    {aiAnswersLoading
                      ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" /> Генерация...</>
                      : <><Wand2 className="w-4 h-4 mr-1" /> ИИ-ответы</>}
                  </Button>
                </div>
                {gaps.map((g, i) => (
                  <Card key={g.id} className="shadow-card border-0">
                    <CardContent className="pt-4 pb-3">
                      <div className="flex items-start gap-3">
                        <span className="w-7 h-7 rounded-full gradient-primary flex items-center justify-center text-xs font-bold text-primary-foreground shrink-0 mt-0.5">
                          {i + 1}
                        </span>
                        <div className="flex-1 space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="font-display font-bold text-foreground">{g.word}</span>
                            <span className="text-xs text-muted-foreground">(правильный ответ)</span>
                          </div>
                          <Input
                            placeholder="Альтернативные ответы (через запятую)"
                            value={g.accepted.join(', ')}
                            onChange={e => updateGap(g.id, 'accepted', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
                            className="text-sm"
                          />
                          <Input
                            placeholder="Подсказка (необязательно)"
                            value={g.hint}
                            onChange={e => updateGap(g.id, 'hint', e.target.value)}
                            className="text-sm"
                          />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
