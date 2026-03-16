import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Eye, Sparkles, Loader2, Save } from 'lucide-react';

interface GapData {
  id: string;
  word: string;
  accepted: string[];
  hint: string;
}

export default function CreateAssignment() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [title, setTitle] = useState(searchParams.get('title') || '');
  const [instruction, setInstruction] = useState(searchParams.get('instruction') || '');
  const [textBody, setTextBody] = useState(searchParams.get('text') || '');
  const [gaps, setGaps] = useState<GapData[]>([]);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [showAiInput, setShowAiInput] = useState(false);
  const [aiInputText, setAiInputText] = useState('');

  // Auto-parse gaps or auto-suggest when text comes from URL params (OCR flow)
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
        // Auto-trigger AI suggestion for plain text from OCR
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

      // Auto-parse gaps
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

  const handleSave = async () => {
    if (!user || !title.trim() || !textBody.trim()) {
      toast({ title: 'Заполните название и текст задания', variant: 'destructive' });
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
    const { data: assignment, error } = await supabase.from('assignments').insert({
      teacher_id: user.id,
      title: title.trim(),
      instruction: instruction.trim() || null,
      text_body: textBody,
      task_type: 'fill_gaps' as const,
      status: 'draft' as const,
    }).select().single();

    if (error || !assignment) {
      toast({ title: 'Ошибка сохранения', description: error?.message, variant: 'destructive' });
      setSaving(false);
      return;
    }

    const gapInserts = currentGaps.map((g, i) => ({
      assignment_id: assignment.id,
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
            <Button variant="hero" size="sm" onClick={handleSave} disabled={saving}>
              <Save className="w-4 h-4 mr-1" />
              {saving ? 'Сохранение...' : 'Сохранить'}
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-3xl">
        {preview ? (
          <Card className="shadow-card border-0">
            <CardContent className="pt-6">
              <h2 className="text-xl font-display font-bold text-foreground mb-2">{title || 'Без названия'}</h2>
              {instruction && <p className="text-muted-foreground mb-4 italic">{instruction}</p>}
              <div className="text-foreground leading-relaxed whitespace-pre-wrap text-lg">
                {renderPreview()}
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            {/* AI Suggest Block */}
            <Card className="shadow-card border-0 border-l-4 border-l-primary">
              <CardContent className="pt-5 pb-4">
                {showAiInput ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 mb-2">
                      <Sparkles className="w-5 h-5 text-primary" />
                      <h3 className="font-display font-semibold text-foreground">ИИ-генерация пропусков</h3>
                    </div>
                    <p className="text-sm text-muted-foreground">Вставьте английский текст, и ИИ предложит какие слова скрыть</p>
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
                      <p className="font-display font-semibold text-foreground">Создать с помощью ИИ</p>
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
              <Input placeholder="Fill in the gaps with the correct form of the verb" value={instruction} onChange={e => setInstruction(e.target.value)} />
            </div>

            <div className="space-y-2">
              <Label className="font-display font-semibold">Текст задания</Label>
              <p className="text-sm text-muted-foreground">
                Оберните слова-ответы в {"{{двойные скобки}}"}, чтобы создать пропуски. Например: She {"{{goes}}"} to school.
              </p>
              <Textarea
                placeholder={`She {{goes}} to school every day.\nThey {{are}} playing football now.`}
                value={textBody}
                onChange={e => setTextBody(e.target.value)}
                className="min-h-[200px] font-mono text-sm"
              />
            </div>

            {/* Action buttons based on text state */}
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
                <h3 className="font-display font-semibold text-foreground">Найденные пропуски ({gaps.length})</h3>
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
