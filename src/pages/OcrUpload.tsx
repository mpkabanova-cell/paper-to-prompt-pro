import { useState, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, Upload, Loader2, FileText, Check, Sparkles } from 'lucide-react';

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
  const [selectedExercise, setSelectedExercise] = useState<number | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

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
      setSelectedExercise(null);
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
      toast({ title: `Распознано ${data.exercises?.length || 0} упражнений! 📖` });
    } catch (err: any) {
      toast({ title: 'Ошибка OCR', description: err.message, variant: 'destructive' });
    }
    setProcessing(false);
  };

  // Check if text contains blanks/underscores that indicate gaps
  const detectGapsInText = (text: string): string => {
    // Replace common blank patterns: ___, _______, (___), [___], ... with {{}} syntax
    // Also detect numbered blanks like "1. ___" 
    let processed = text;
    // Pattern: underscores (3+) possibly with surrounding parens/brackets
    processed = processed.replace(/[\(\[]*_{3,}[\)\]]*/g, '{{___}}');
    // Pattern: dots used as blanks (3+)
    processed = processed.replace(/\.{4,}/g, '{{...}}');
    return processed;
  };

  const hasGaps = (text: string): boolean => {
    return /\{\{.+?\}\}/.test(text) || /_{3,}/.test(text) || /\.{4,}/.test(text);
  };

  const handleUseExercise = (exercise: Exercise) => {
    const text = exercise.text;
    const instruction = exercise.instruction || '';
    const title = `Упражнение ${exercise.number}`;
    
    if (hasGaps(text)) {
      const processedText = detectGapsInText(text);
      navigate(`/create?title=${encodeURIComponent(title)}&instruction=${encodeURIComponent(instruction)}&text=${encodeURIComponent(processedText)}`);
    } else {
      navigate(`/create?title=${encodeURIComponent(title)}&instruction=${encodeURIComponent(instruction)}&text=${encodeURIComponent(text)}&suggest=1`);
    }
  };

  // Send ALL exercises as separate blocks to the constructor
  const handleUseAllExercises = () => {
    if (!result || result.exercises.length === 0) return;
    const exercises = result.exercises.map(ex => ({
      number: ex.number,
      instruction: ex.instruction || '',
      text: hasGaps(ex.text) ? detectGapsInText(ex.text) : ex.text,
    }));
    sessionStorage.setItem('ocr_exercises', JSON.stringify(exercises));
    const title = result.exercises.length > 1 ? `Упражнения ${result.exercises[0].number}-${result.exercises[result.exercises.length - 1].number}` : `Упражнение ${result.exercises[0].number}`;
    navigate(`/create?title=${encodeURIComponent(title)}`);
  };

  const handleUseFullText = () => {
    if (!result) return;
    const text = result.full_text;
    if (hasGaps(text)) {
      const processedText = detectGapsInText(text);
      navigate(`/create?text=${encodeURIComponent(processedText)}`);
    } else {
      navigate(`/create?text=${encodeURIComponent(text)}&suggest=1`);
    }
  };

  // Send exercise text directly to AI for gap suggestions, then navigate
  const handleAiSuggestForExercise = async (exercise: Exercise) => {
    setAiLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('suggest-gaps', {
        body: { text: exercise.text },
      });
      if (error) throw error;
      if (data.error) throw new Error(data.error);

      const title = data.title || `Упражнение ${exercise.number}`;
      const instruction = data.instruction || exercise.instruction || '';
      const text = data.text_with_gaps || exercise.text;
      navigate(`/create?title=${encodeURIComponent(title)}&instruction=${encodeURIComponent(instruction)}&text=${encodeURIComponent(text)}`);
    } catch (err: any) {
      toast({ title: 'Ошибка ИИ', description: err.message, variant: 'destructive' });
    }
    setAiLoading(false);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <h1 className="text-xl font-display font-bold text-foreground">Создать из фото</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-3xl">
        {/* Upload area */}
        {!imagePreview && (
          <Card className="shadow-card border-0">
            <CardContent className="py-12">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleFileSelect}
              />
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

        {/* Image preview */}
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

        {/* OCR Results */}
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

            {/* Exercises found */}
            {result.exercises.length > 0 && (
              <div className="space-y-3">
                <h3 className="font-display font-semibold text-foreground">Найденные упражнения ({result.exercises.length})</h3>
                {result.exercises.map((ex, i) => {
                  const textHasGaps = hasGaps(ex.text);
                  return (
                    <Card
                      key={i}
                      className={`shadow-card border-0 cursor-pointer transition-all ${selectedExercise === i ? 'ring-2 ring-primary' : 'hover:shadow-elevated'}`}
                      onClick={() => setSelectedExercise(i)}
                    >
                      <CardContent className="pt-5 pb-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="w-7 h-7 rounded-full gradient-primary flex items-center justify-center text-xs font-bold text-primary-foreground shrink-0">
                                {ex.number}
                              </span>
                              {ex.instruction && (
                                <span className="text-sm text-muted-foreground italic">{ex.instruction}</span>
                              )}
                              {textHasGaps && (
                                <span className="text-xs px-2 py-0.5 rounded-full bg-success/10 text-success font-medium">Есть пропуски</span>
                              )}
                            </div>
                            <p className="text-foreground text-sm mt-2 line-clamp-3">{ex.text}</p>
                          </div>
                          {selectedExercise === i && (
                            <Check className="w-5 h-5 text-primary shrink-0" />
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}

                {selectedExercise !== null && (
                  <div className="space-y-2">
                    {hasGaps(result.exercises[selectedExercise].text) ? (
                      <Button
                        variant="hero"
                        className="w-full"
                        onClick={() => handleUseExercise(result.exercises[selectedExercise])}
                      >
                        Создать задание из упражнения {result.exercises[selectedExercise].number}
                      </Button>
                    ) : (
                      <>
                        <Button
                          variant="hero"
                          className="w-full"
                          onClick={() => handleAiSuggestForExercise(result.exercises[selectedExercise])}
                          disabled={aiLoading}
                        >
                          {aiLoading ? (
                            <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> ИИ создаёт пропуски...</>
                          ) : (
                            <><Sparkles className="w-4 h-4 mr-2" /> ИИ предложит пропуски</>
                          )}
                        </Button>
                        <Button
                          variant="outline"
                          className="w-full"
                          onClick={() => handleUseExercise(result.exercises[selectedExercise])}
                        >
                          Использовать как есть
                        </Button>
                      </>
                    )}
                  </div>
                )}

                {/* Use ALL exercises as separate blocks */}
                {result.exercises.length > 1 && (
                  <Button variant="hero" className="w-full" onClick={handleUseAllExercises}>
                    📋 Все {result.exercises.length} упражнений → отдельные блоки
                  </Button>
                )}
              </div>
            )}

            {/* Full text */}
            <Card className="shadow-card border-0">
              <CardContent className="pt-5 pb-4">
                <h3 className="font-display font-semibold text-foreground mb-2">Полный текст</h3>
                <p className="text-sm text-foreground whitespace-pre-wrap max-h-[200px] overflow-y-auto">{result.full_text}</p>
                <Button variant="outline" className="w-full mt-3" onClick={handleUseFullText}>
                  Использовать весь текст
                </Button>
              </CardContent>
            </Card>

            <Button variant="ghost" className="w-full" onClick={() => { setImagePreview(null); setImageBase64(null); setResult(null); }}>
              Загрузить другое фото
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
