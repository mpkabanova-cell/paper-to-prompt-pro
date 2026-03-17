import { useState, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, Upload, Loader2, FileText, Sparkles } from 'lucide-react';
import { ru } from '@/lib/pluralize';

interface Exercise {
  number: string;
  instruction?: string;
  text: string;
}

interface OcrResult {
  full_text: string;
  exercises: Exercise[];
  confidence: number;
}

export default function OcrUpload() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<OcrResult | null>(null);
  const [useAiAnswers, setUseAiAnswers] = useState(false);
  const [aiProcessing, setAiProcessing] = useState(false);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Загрузите изображение', description: 'JPG, PNG или WEBP', variant: 'destructive' });
      return;
    }
    setMimeType(file.type);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      setImagePreview(dataUrl);
      setImageBase64(dataUrl.split(',')[1]);
      setResult(null);
    };
    reader.readAsDataURL(file);
  };

  const handleOcr = async () => {
    if (!imageBase64) return;
    setProcessing(true);
    try {
      const { data, error } = await supabase.functions.invoke('ocr-textbook', {
        body: { image_base64: imageBase64, mime_type: mimeType },
      });
      if (error) throw error;
      if (data.error) throw new Error(data.error);
      setResult(data as OcrResult);
      toast({ title: `${ru.exercise(data.exercises?.length || 0)} распознано! 📖` });
    } catch (err: any) {
      toast({ title: 'Ошибка OCR', description: err.message, variant: 'destructive' });
    }
    setProcessing(false);
  };

  const detectGapsInText = (text: string): string => {
    let processed = text;
    processed = processed.replace(/[\(\[]*_{3,}[\)\]]*/g, '{{___}}');
    processed = processed.replace(/\.{4,}/g, '{{...}}');
    return processed;
  };

  const hasGaps = (text: string): boolean => {
    return /\{\{.+?\}\}/.test(text) || /_{3,}/.test(text) || /\.{4,}/.test(text);
  };

  // Call AI to suggest gaps for a single text
  const aiSuggestGaps = async (text: string): Promise<{ text_with_gaps: string; title?: string; instruction?: string } | null> => {
    try {
      const { data, error } = await supabase.functions.invoke('suggest-gaps', { body: { text } });
      if (error) throw error;
      if (data.error) throw new Error(data.error);
      return data;
    } catch {
      return null;
    }
  };

  // Option 1: All text as ONE assignment
  const handleOneAssignment = async () => {
    if (!result) return;
    const fullText = result.full_text;

    if (useAiAnswers) {
      setAiProcessing(true);
      const aiResult = await aiSuggestGaps(fullText);
      setAiProcessing(false);
      if (aiResult) {
        const text = aiResult.text_with_gaps || fullText;
        const title = aiResult.title || 'Задание из фото';
        const instruction = aiResult.instruction || '';
        navigate(`/create?title=${encodeURIComponent(title)}&instruction=${encodeURIComponent(instruction)}&text=${encodeURIComponent(text)}`);
        return;
      }
    }

    // No AI — auto-wrap bare ___ into {{___}}
    let processedText = fullText;
    if (!/\{\{.+?\}\}/.test(processedText) && /_{3,}/.test(processedText)) {
      processedText = processedText.replace(/_{3,}/g, '{{___}}');
    }
    navigate(`/create?text=${encodeURIComponent(processedText)}`);
  };

  // Option 2: Each exercise as a separate assignment block
  const handleSeparateBlocks = async () => {
    if (!result || result.exercises.length === 0) return;

    let exercises = result.exercises.map(ex => {
      let text = ex.text;
      if (!/\{\{.+?\}\}/.test(text) && /_{3,}/.test(text)) {
        text = text.replace(/_{3,}/g, '{{___}}');
      }
      return { number: ex.number, instruction: ex.instruction || '', text };
    });

    if (useAiAnswers) {
      setAiProcessing(true);
      // Process each exercise through AI
      const processed = await Promise.all(
        exercises.map(async (ex) => {
          const aiResult = await aiSuggestGaps(ex.text);
          if (aiResult?.text_with_gaps) {
            return { ...ex, text: aiResult.text_with_gaps, instruction: aiResult.instruction || ex.instruction };
          }
          return ex;
        })
      );
      exercises = processed;
      setAiProcessing(false);
    }

    sessionStorage.setItem('ocr_exercises', JSON.stringify(exercises));
    const title = exercises.length > 1
      ? `Упражнения ${exercises[0].number}–${exercises[exercises.length - 1].number}`
      : `Упражнение ${exercises[0].number}`;
    navigate(`/create?title=${encodeURIComponent(title)}`);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <h1 className="text-xl font-display font-bold text-foreground">Из файла</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-3xl">
        {/* Upload area */}
        {!imagePreview && (
          <Card className="shadow-card border-0">
            <CardContent className="py-12">
              <input ref={fileInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileSelect} />
              <div className="text-center">
                <div className="w-20 h-20 rounded-2xl gradient-primary flex items-center justify-center mx-auto mb-6">
                  <Camera className="w-10 h-10 text-primary-foreground" />
                </div>
                <h2 className="text-xl font-display font-bold text-foreground mb-2">Загрузите фото учебника</h2>
                <p className="text-muted-foreground mb-6">Сфотографируйте страницу или загрузите скан</p>
                <Button variant="hero" size="lg" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="w-5 h-5 mr-2" /> Выбрать файл
                </Button>
                <p className="text-xs text-muted-foreground mt-4">JPG, PNG, WEBP — до 10 МБ</p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Image preview — before OCR */}
        {imagePreview && !result && (
          <div className="space-y-4">
            <Card className="shadow-card border-0 overflow-hidden">
              <img src={imagePreview} alt="Uploaded" className="w-full max-h-[400px] object-contain bg-muted" />
            </Card>
            <div className="flex gap-3">
              <Button variant="hero" className="flex-1" onClick={handleOcr} disabled={processing}>
                {processing ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Распознавание...</>
                ) : (
                  <><FileText className="w-4 h-4 mr-2" /> Распознать текст</>
                )}
              </Button>
              <Button variant="outline" onClick={() => { setImagePreview(null); setImageBase64(null); }}>
                Другое фото
              </Button>
            </div>
          </div>
        )}

        {/* OCR Results — choice screen */}
        {result && (
          <div className="space-y-6">
            {imagePreview && (
              <Card className="shadow-card border-0 overflow-hidden">
                <img src={imagePreview} alt="Source" className="w-full max-h-[200px] object-contain bg-muted" />
              </Card>
            )}

            {/* Confidence */}
            <div className="flex items-center gap-2">
              <div className={`w-3 h-3 rounded-full ${result.confidence > 0.7 ? 'bg-success' : result.confidence > 0.4 ? 'bg-warning' : 'bg-destructive'}`} />
              <span className="text-sm text-muted-foreground">
                Уверенность: {Math.round(result.confidence * 100)}%
              </span>
            </div>

            {/* Exercises preview */}
            {result.exercises.length > 0 && (
              <div className="space-y-2">
                <h3 className="font-display font-semibold text-foreground">
                  Найдено {result.exercises.length} упражнени{result.exercises.length === 1 ? 'е' : result.exercises.length < 5 ? 'я' : 'й'}
                </h3>
                {result.exercises.map((ex, i) => (
                  <Card key={i} className="shadow-card border-0">
                    <CardContent className="py-3 px-4">
                      <div className="flex items-start gap-2">
                        <span className="w-6 h-6 rounded-full gradient-primary flex items-center justify-center text-[10px] font-bold text-primary-foreground shrink-0 mt-0.5">
                          {ex.number}
                        </span>
                        <div className="flex-1 min-w-0">
                          {ex.instruction && <p className="text-xs text-muted-foreground italic mb-0.5">{ex.instruction}</p>}
                          <p className="text-foreground text-sm line-clamp-2">{ex.text}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {/* Full text fallback if no exercises */}
            {result.exercises.length === 0 && (
              <Card className="shadow-card border-0">
                <CardContent className="pt-5 pb-4">
                  <h3 className="font-display font-semibold text-foreground mb-2">Распознанный текст</h3>
                  <p className="text-sm text-foreground whitespace-pre-wrap max-h-[200px] overflow-y-auto">{result.full_text}</p>
                </CardContent>
              </Card>
            )}

            {/* AI checkbox */}
            <label className="flex items-center gap-3 p-4 rounded-xl border border-border bg-card cursor-pointer hover:bg-accent/30 transition-colors">
              <Checkbox checked={useAiAnswers} onCheckedChange={(v) => setUseAiAnswers(v === true)} />
              <div>
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <span className="font-display font-semibold text-foreground text-sm">Добавить правильные ответы с помощью ИИ</span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">ИИ определит пропуски и заполнит верные ответы автоматически</p>
              </div>
            </label>

            {/* AI processing overlay */}
            {aiProcessing && (
              <div className="flex items-center justify-center gap-3 p-6 rounded-xl bg-primary/5 border border-primary/20">
                <Loader2 className="w-5 h-5 animate-spin text-primary" />
                <span className="font-display font-semibold text-foreground">ИИ создаёт пропуски и ответы...</span>
              </div>
            )}

            {/* Action buttons */}
            {!aiProcessing && (
              <div className="space-y-3">
                {/* Separate blocks — primary if multiple exercises */}
                {result.exercises.length > 1 && (
                  <Button variant="hero" className="w-full" size="lg" onClick={handleSeparateBlocks}>
                    📋 {ru.assignment(result.exercises.length)} отдельно
                  </Button>
                )}

                {/* One assignment */}
                <Button
                  variant={result.exercises.length > 1 ? 'outline' : 'hero'}
                  className="w-full"
                  size="lg"
                  onClick={handleOneAssignment}
                >
                  Одно задание из всего текста
                </Button>
              </div>
            )}

            <Button variant="ghost" className="w-full" onClick={() => { setImagePreview(null); setImageBase64(null); setResult(null); }}>
              Загрузить другое фото
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
