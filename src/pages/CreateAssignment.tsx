import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { useNavigate, useSearchParams, useParams } from 'react-router-dom';
import {
  ArrowLeft, Eye, Sparkles, Loader2, Save, Wand2,
  Headphones, FileText, Upload, X, Play, Pause,
  ListChecks, ArrowLeftRight, GripVertical, Plus, Trash2, EyeOff,
  Camera, Type, ChevronUp, ChevronDown, Copy,
  Bold, Italic, Underline, List, ListOrdered,
  Globe, MessageSquare
} from 'lucide-react';
import { ru } from '@/lib/pluralize';
import { FileUploadButton } from '@/components/FileUploadButton';
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors,
  DragEndEvent
} from '@dnd-kit/core';
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates,
  horizontalListSortingStrategy, useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/* ── Types ───────────────────────────────────────────────────── */
interface GapData { id: string; word: string; accepted: string[]; hint: string; gapMode?: 'input' | 'dropdown'; dropdownOptions?: string[]; }
interface McOption { id: string; text: string; isCorrect: boolean; }
interface McQuestion { id: string; question: string; options: McOption[]; }
interface MatchPair { id: string; left: string; right: string; }
interface OcrExercise { number: string; instruction?: string; text: string; }
interface OcrResult { full_text: string; exercises: OcrExercise[]; confidence: number; }

type MechanicType = 'fill_gaps' | 'listening' | 'multiple_choice' | 'matching' | 'word_order';

interface TextBlock {
  type: 'text';
  id: string;
  content: string; // HTML content
}

interface MechanicBlock {
  type: 'mechanic';
  id: string;
  mechanic: MechanicType;
  textBody?: string;
  audioUrl?: string;
  gaps?: GapData[];
  gapDisplayMode?: 'input' | 'dropdown'; // global gap mode
  globalDropdownOptions?: string[]; // global dropdown distractors
  mcQuestions?: McQuestion[];
  matchPairs?: MatchPair[];
  wordOrderSentences?: { id: string; correct: string }[];
}

type Block = TextBlock | MechanicBlock;

const MECHANIC_TYPES: { mode: MechanicType; icon: any; label: string; gradient: string }[] = [
  { mode: 'fill_gaps', icon: FileText, label: 'Пропуски', gradient: 'gradient-primary' },
  { mode: 'multiple_choice', icon: ListChecks, label: 'Выбор', gradient: 'gradient-accent' },
  { mode: 'matching', icon: ArrowLeftRight, label: 'Соединение', gradient: 'gradient-warm' },
  { mode: 'word_order', icon: GripVertical, label: 'Порядок', gradient: 'gradient-hero' },
  { mode: 'listening', icon: Headphones, label: 'Аудирование', gradient: 'gradient-warm' },
];

/* ── Sortable word chip ─────────────────────────────────────── */
function SortableWordChip({ id, word }: { id: string; word: string }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1, touchAction: 'none' as const };
  return (
    <span ref={setNodeRef} style={style} {...attributes} {...listeners}
      className="px-3 py-1.5 rounded-lg text-sm font-semibold cursor-grab active:cursor-grabbing select-none inline-flex items-center gap-1 bg-primary text-primary-foreground">
      <GripVertical className="w-3 h-3 opacity-50" />{word}
    </span>
  );
}

/* ── Gap Editor with raw string inputs ───────────────────────── */
function GapEditor({ gap, index, block, onUpdate }: {
  gap: GapData; index: number; block: MechanicBlock;
  onUpdate: (gaps: GapData[]) => void;
}) {
  const [acceptedRaw, setAcceptedRaw] = useState(gap.accepted.join(', '));
  const [dropdownRaw, setDropdownRaw] = useState((gap.dropdownOptions || []).join(', '));

  // Sync raw text back to data on blur
  const commitAccepted = () => {
    const parsed = acceptedRaw.split(',').map(s => s.trim()).filter(Boolean);
    const upd = (block.gaps || []).map(g => g.id === gap.id ? { ...g, accepted: parsed } : g);
    onUpdate(upd);
  };

  const commitDropdown = () => {
    const parsed = dropdownRaw.split(',').map(s => s.trim()).filter(Boolean);
    const upd = (block.gaps || []).map(g => g.id === gap.id ? { ...g, dropdownOptions: parsed } : g);
    onUpdate(upd);
  };

  // Sync from external changes (e.g. AI answers)
  useEffect(() => { setAcceptedRaw(gap.accepted.join(', ')); }, [gap.accepted.join(',')]);
  useEffect(() => { setDropdownRaw((gap.dropdownOptions || []).join(', ')); }, [(gap.dropdownOptions || []).join(',')]);

  return (
    <div className="flex items-start gap-2 p-2 bg-muted/30 rounded-lg">
      <span className="w-6 h-6 rounded-full gradient-primary flex items-center justify-center text-[10px] font-bold text-primary-foreground shrink-0 mt-0.5">{index + 1}</span>
      <div className="flex-1 space-y-1">
        <span className="font-bold text-foreground text-xs">{gap.word}</span>
        <Input placeholder="Альтернативы (через запятую)" value={acceptedRaw}
          onChange={e => setAcceptedRaw(e.target.value)}
          onBlur={commitAccepted}
          className="text-xs h-7" />
        <Input placeholder="Подсказка" value={gap.hint}
          onChange={e => {
            const upd = (block.gaps || []).map(g => g.id === gap.id ? { ...g, hint: e.target.value } : g);
            onUpdate(upd);
          }} className="text-xs h-7" />
        {/* Per-gap mode override */}
        <div className="flex items-center gap-2">
          <Select value={gap.gapMode || 'global'} onValueChange={(v: string) => {
            const upd = (block.gaps || []).map(g => g.id === gap.id ? { ...g, gapMode: v === 'global' ? undefined : v as 'input' | 'dropdown' } : g);
            onUpdate(upd);
          }}>
            <SelectTrigger className="h-7 text-xs w-36"><SelectValue placeholder="Как у всех" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="global">Как у всех</SelectItem>
              <SelectItem value="input">Ввод текста</SelectItem>
              <SelectItem value="dropdown">Выпадающий список</SelectItem>
            </SelectContent>
          </Select>
          {(gap.gapMode === 'dropdown') && (
            <Input placeholder="Свои варианты (через запятую)" value={dropdownRaw}
              onChange={e => setDropdownRaw(e.target.value)}
              onBlur={commitDropdown}
              className="text-xs h-7 flex-1" />
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Rich Text Editor ────────────────────────────────────────── */
function RichTextEditor({ content, onChange }: { content: string; onChange: (html: string) => void }) {
  const editorRef = useRef<HTMLDivElement>(null);
  const isInternalChange = useRef(false);

  useEffect(() => {
    if (editorRef.current && !isInternalChange.current) {
      if (editorRef.current.innerHTML !== content) {
        editorRef.current.innerHTML = content;
      }
    }
    isInternalChange.current = false;
  }, [content]);

  const handleInput = () => {
    if (editorRef.current) {
      isInternalChange.current = true;
      onChange(editorRef.current.innerHTML);
    }
  };

  const execCmd = (cmd: string, value?: string) => {
    document.execCommand(cmd, false, value);
    editorRef.current?.focus();
    handleInput();
  };

  return (
    <div className="border border-input rounded-xl overflow-hidden bg-background">
      <div className="flex items-center gap-0.5 p-1.5 border-b border-border bg-muted/30">
        <button type="button" onClick={() => execCmd('bold')} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-accent text-foreground transition-colors">
          <Bold className="w-4 h-4" />
        </button>
        <button type="button" onClick={() => execCmd('italic')} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-accent text-foreground transition-colors">
          <Italic className="w-4 h-4" />
        </button>
        <button type="button" onClick={() => execCmd('underline')} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-accent text-foreground transition-colors">
          <Underline className="w-4 h-4" />
        </button>
        <div className="w-px h-5 bg-border mx-1" />
        <button type="button" onClick={() => execCmd('insertUnorderedList')} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-accent text-foreground transition-colors">
          <List className="w-4 h-4" />
        </button>
        <button type="button" onClick={() => execCmd('insertOrderedList')} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-accent text-foreground transition-colors">
          <ListOrdered className="w-4 h-4" />
        </button>
      </div>
      <div
        ref={editorRef}
        contentEditable
        onInput={handleInput}
        className="min-h-[100px] p-3 text-sm text-foreground outline-none prose prose-sm max-w-none [&>*]:my-1"
        style={{ wordBreak: 'break-word' }}
      />
    </div>
  );
}

/* ── AI Text Generator Dialog ────────────────────────────────── */
function AiTextGenerator({ onGenerate }: { onGenerate: (content: string, title: string) => void }) {
  const [prompt, setPrompt] = useState('');
  const [language, setLanguage] = useState<'ru' | 'en'>('ru');
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const generate = async () => {
    if (!prompt.trim()) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('generate-text', {
        body: { prompt: prompt.trim(), language },
      });
      if (error) throw error;
      if (data.error) throw new Error(data.error);
      onGenerate(data.content || '', data.title || '');
      setPrompt('');
      toast({ title: 'Текст сгенерирован ✨' });
    } catch (err: any) {
      toast({ title: 'Ошибка ИИ', description: err.message, variant: 'destructive' });
    }
    setLoading(false);
  };

  return (
    <div className="space-y-3">
      <Textarea
        placeholder="Опишите, какой текст нужен: объяснение грамматики, текст для чтения, инструкция..."
        value={prompt}
        onChange={e => setPrompt(e.target.value)}
        className="min-h-[80px] text-sm"
      />
      <div className="flex items-center gap-2">
        <div className="flex rounded-xl border border-border overflow-hidden">
          <button type="button" onClick={() => setLanguage('ru')}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${language === 'ru' ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground hover:bg-accent'}`}>
            🇷🇺 Русский
          </button>
          <button type="button" onClick={() => setLanguage('en')}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${language === 'en' ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground hover:bg-accent'}`}>
            🇬🇧 English
          </button>
        </div>
        <Button variant="hero" size="sm" onClick={generate} disabled={loading || !prompt.trim()} className="ml-auto">
          {loading ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Sparkles className="w-4 h-4 mr-1" />}
          Сгенерировать
        </Button>
      </div>
    </div>
  );
}

export default function CreateAssignment() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { assignmentId: editId } = useParams();
  const isEdit = !!editId;
  const audioInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(searchParams.get('title') || '');
  const [instruction, setInstruction] = useState(searchParams.get('instruction') || '');
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [editLoading, setEditLoading] = useState(isEdit);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiAnswersLoading, setAiAnswersLoading] = useState<string | null>(null);
  const [showAddBlock, setShowAddBlock] = useState(false);
  const [showAiGenerator, setShowAiGenerator] = useState(false);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);

  // Audio state (for listening blocks)
  const [pendingAudioFile, setPendingAudioFile] = useState<{ blockId: string; file: File; previewUrl: string } | null>(null);

  // OCR state
  const [ocrImagePreview, setOcrImagePreview] = useState<string | null>(null);
  const [ocrImageBase64, setOcrImageBase64] = useState<string | null>(null);
  const [ocrMimeType, setOcrMimeType] = useState('image/jpeg');
  const [ocrProcessing, setOcrProcessing] = useState(false);
  const [ocrTargetBlockId, setOcrTargetBlockId] = useState<string | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [ocrUseAiAnswers, setOcrUseAiAnswers] = useState(false);
  const [ocrAiProcessing, setOcrAiProcessing] = useState(false);

  // Preview state
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, string>>({});
  const [previewResults, setPreviewResults] = useState<Record<string, boolean> | null>(null);
  const [previewMcAnswers, setPreviewMcAnswers] = useState<Record<string, string>>({});
  const [previewMatchAnswers, setPreviewMatchAnswers] = useState<Record<string, string>>({});
  const [previewWordOrder, setPreviewWordOrder] = useState<Record<string, string[]>>({});
  const [previewShuffledWords, setPreviewShuffledWords] = useState<Record<string, string[]>>({});

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  /* ── Load existing assignment for edit ──────────────────── */
  useEffect(() => {
    if (!editId || !user) return;
    const load = async () => {
      const { data: a } = await supabase.from('assignments').select('*').eq('id', editId).eq('teacher_id', user.id).single();
      if (!a) { toast({ title: 'Задание не найдено', variant: 'destructive' }); navigate('/assignments'); return; }

      setTitle(a.title);
      setInstruction(a.instruction || '');

      const settings = a.settings_json as any;

      // New multi-block format
      if (settings?.blocks && Array.isArray(settings.blocks)) {
        // Load gaps for mechanic blocks
        const { data: gapsData } = await supabase.from('gaps').select('*').eq('assignment_id', editId).order('gap_order');
        const loadedBlocks: Block[] = settings.blocks.map((b: any) => {
          if (b.type === 'text') return { type: 'text' as const, id: b.id, content: b.content || '' };
          // Mechanic block
          const mBlock: MechanicBlock = {
            type: 'mechanic', id: b.id, mechanic: b.mechanic,
            textBody: b.textBody || '', audioUrl: b.audioUrl || undefined,
            gaps: [], mcQuestions: b.mcQuestions || [], matchPairs: b.matchPairs || [],
            wordOrderSentences: b.wordOrderSentences || [],
          };
          // Load gaps from DB for this block
          if ((b.mechanic === 'fill_gaps' || b.mechanic === 'listening') && gapsData) {
            const blockGaps = gapsData.filter((g: any) => {
              // Match by gap_order range or by assignment
              return true; // We'll match all gaps since old format doesn't have block association
            });
            if (b.gaps && Array.isArray(b.gaps)) {
              mBlock.gaps = b.gaps;
            } else {
              mBlock.gaps = blockGaps.map((g: any) => ({
                id: g.id, word: g.correct_answer,
                accepted: Array.isArray(g.accepted_answers) ? g.accepted_answers as string[] : [],
                hint: g.hint_text || '',
              }));
            }
          }
          return mBlock;
        });
        setBlocks(loadedBlocks);
      } else {
        // Legacy single-mechanic format → convert to blocks
        const { data: gapsData } = await supabase.from('gaps').select('*').eq('assignment_id', editId).order('gap_order');
        const mechBlock: MechanicBlock = {
          type: 'mechanic', id: crypto.randomUUID(), mechanic: a.task_type as MechanicType,
          textBody: a.text_body || '', audioUrl: a.audio_url || undefined,
          gaps: (gapsData || []).map((g: any) => ({
            id: g.id, word: g.correct_answer,
            accepted: Array.isArray(g.accepted_answers) ? g.accepted_answers as string[] : [],
            hint: g.hint_text || '',
          })),
          mcQuestions: settings?.questions || [],
          matchPairs: settings?.pairs || [],
          wordOrderSentences: settings?.sentences || [],
        };
        setBlocks([mechBlock]);
      }
      setEditLoading(false);
    };
    load();
  }, [editId, user]);

  // Auto-create from URL params or sessionStorage (OCR multi-exercise)
  useEffect(() => {
    if (isEdit || blocks.length > 0) return;

    // Check for OCR multi-exercise data in sessionStorage
    const ocrData = sessionStorage.getItem('ocr_exercises');
    if (ocrData) {
      sessionStorage.removeItem('ocr_exercises');
      try {
        const exercises = JSON.parse(ocrData) as { number: string; instruction?: string; text: string }[];
        const newBlocks: Block[] = exercises.map(ex => {
          const regex = /\{\{(.+?)\}\}/g;
          const gaps: GapData[] = [];
          let match;
          while ((match = regex.exec(ex.text)) !== null) {
            gaps.push({ id: crypto.randomUUID(), word: match[1].trim(), accepted: [], hint: '' });
          }
          return {
            type: 'mechanic' as const, id: crypto.randomUUID(), mechanic: 'fill_gaps' as MechanicType,
            textBody: ex.text, gaps, mcQuestions: [], matchPairs: [], wordOrderSentences: [],
          };
        });
        if (newBlocks.length > 0) {
          setBlocks(newBlocks);
          if (!title && exercises[0]) setTitle(searchParams.get('title') || `Упражнение ${exercises[0].number}`);
          return;
        }
      } catch {}
    }

    const text = searchParams.get('text') || '';
    const mode = (searchParams.get('mode') as MechanicType) || 'fill_gaps';
    if (text) {
      const regex = /\{\{(.+?)\}\}/g;
      const newGaps: GapData[] = [];
      let match;
      while ((match = regex.exec(text)) !== null) {
        newGaps.push({ id: crypto.randomUUID(), word: match[1].trim(), accepted: [], hint: '' });
      }
      setBlocks([{
        type: 'mechanic', id: crypto.randomUUID(), mechanic: mode,
        textBody: text, gaps: newGaps, mcQuestions: [], matchPairs: [], wordOrderSentences: [],
      }]);
    }
  }, []);

  /* ── Block operations ────────────────────────────────────── */
  const addTextBlock = () => {
    setBlocks(prev => [...prev, { type: 'text', id: crypto.randomUUID(), content: '' }]);
    setShowAddBlock(false);
  };

  const addMechanicBlock = (mechanic: MechanicType) => {
    setBlocks(prev => [...prev, {
      type: 'mechanic', id: crypto.randomUUID(), mechanic,
      textBody: '', gaps: [], mcQuestions: [], matchPairs: [], wordOrderSentences: [],
    }]);
    setShowAddBlock(false);
  };

  const addAiTextBlock = (content: string, _title: string) => {
    setBlocks(prev => [...prev, { type: 'text', id: crypto.randomUUID(), content }]);
    setShowAiGenerator(false);
  };

  const removeBlock = (id: string) => {
    setBlocks(prev => prev.filter(b => b.id !== id));
  };

  const moveBlock = (id: string, direction: 'up' | 'down') => {
    setBlocks(prev => {
      const idx = prev.findIndex(b => b.id === id);
      if (idx === -1) return prev;
      const newIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (newIdx < 0 || newIdx >= prev.length) return prev;
      const arr = [...prev];
      [arr[idx], arr[newIdx]] = [arr[newIdx], arr[idx]];
      return arr;
    });
  };

  const duplicateBlock = (id: string) => {
    setBlocks(prev => {
      const idx = prev.findIndex(b => b.id === id);
      if (idx === -1) return prev;
      const block = prev[idx];
      const clone = JSON.parse(JSON.stringify(block));
      clone.id = crypto.randomUUID();
      if (clone.type === 'mechanic' && clone.gaps) {
        clone.gaps = clone.gaps.map((g: GapData) => ({ ...g, id: crypto.randomUUID() }));
      }
      const arr = [...prev];
      arr.splice(idx + 1, 0, clone);
      return arr;
    });
  };

  const updateBlock = (id: string, updates: Partial<Block>) => {
    setBlocks(prev => prev.map(b => b.id === id ? { ...b, ...updates } as Block : b));
  };

  const updateMechanicBlock = (id: string, updates: Partial<MechanicBlock>) => {
    setBlocks(prev => prev.map(b => b.id === id && b.type === 'mechanic' ? { ...b, ...updates } : b));
  };

  /* ── OCR ──────────────────────────────────────────────── */
  const clearOcrState = () => {
    setOcrImagePreview(null);
    setOcrImageBase64(null);
    setOcrTargetBlockId(null);
    setOcrResult(null);
    setOcrAiProcessing(false);
  };

  const extractGapsFromText = (text: string): GapData[] => {
    const regex = /\{\{(.+?)\}\}/g;
    const newGaps: GapData[] = [];
    let match;
    while ((match = regex.exec(text)) !== null) {
      newGaps.push({ id: crypto.randomUUID(), word: match[1].trim(), accepted: [], hint: '' });
    }
    return newGaps;
  };

  const aiSuggestGapsForText = async (text: string): Promise<{ text_with_gaps?: string; title?: string; instruction?: string } | null> => {
    const { data, error } = await supabase.functions.invoke('suggest-gaps', { body: { text } });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    return data || null;
  };

  const handlePhotoSelect = (blockId: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    setOcrMimeType(file.type);
    setOcrTargetBlockId(blockId);
    setOcrResult(null);
    setOcrUseAiAnswers(false);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      setOcrImagePreview(dataUrl);
      setOcrImageBase64(dataUrl.split(',')[1]);
    };
    reader.readAsDataURL(file);
  };

  const handleOcrProcess = async () => {
    if (!ocrImageBase64 || !ocrTargetBlockId) return;
    setOcrProcessing(true);
    try {
      const { data, error } = await supabase.functions.invoke('ocr-textbook', {
        body: { image_base64: ocrImageBase64, mime_type: ocrMimeType },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setOcrResult(data as OcrResult);
      toast({ title: `Распознано ${data?.exercises?.length || 0} упражнений 📝` });
    } catch (err: any) {
      toast({ title: 'Ошибка OCR', description: err.message, variant: 'destructive' });
    }
    setOcrProcessing(false);
  };

  const applyOcrAsOneAssignment = async () => {
    if (!ocrResult || !ocrTargetBlockId) return;
    const sourceText = ocrResult.full_text || '';
    let finalText = sourceText;

    try {
      if (ocrUseAiAnswers && sourceText.trim()) {
        setOcrAiProcessing(true);
        const ai = await aiSuggestGapsForText(sourceText);
        if (ai?.text_with_gaps) {
          finalText = ai.text_with_gaps;
          if (!title.trim() && ai.title) setTitle(ai.title);
          if (!instruction.trim() && ai.instruction) setInstruction(ai.instruction);
        }
      } else {
        // Auto-wrap bare ___ into {{___}} for gap detection
        if (!/\{\{.+?\}\}/.test(finalText) && /_{3,}/.test(finalText)) {
          finalText = finalText.replace(/_{3,}/g, '{{___}}');
        }
      }

      updateMechanicBlock(ocrTargetBlockId, {
        textBody: finalText,
        gaps: extractGapsFromText(finalText),
      });
      clearOcrState();
      toast({ title: 'OCR применён к текущему заданию ✅' });
    } catch (err: any) {
      toast({ title: 'Ошибка обработки OCR', description: err.message, variant: 'destructive' });
    }
    setOcrAiProcessing(false);
  };

  const applyOcrAsSeparateAssignments = async () => {
    if (!ocrResult || !ocrTargetBlockId) return;

    const sourceExercises: OcrExercise[] = (ocrResult.exercises || []).length > 0
      ? ocrResult.exercises
      : [{ number: '1', instruction: '', text: ocrResult.full_text || '' }];

    const targetBlock = blocks.find(b => b.id === ocrTargetBlockId);
    if (!targetBlock || targetBlock.type !== 'mechanic') return;

    try {
      const processedExercises: OcrExercise[] = [];
      let firstAiInstruction = '';

      if (ocrUseAiAnswers) setOcrAiProcessing(true);

      for (const exercise of sourceExercises) {
        let text = exercise.text || '';
        let instructionText = exercise.instruction || '';

        if (ocrUseAiAnswers && text.trim()) {
          const ai = await aiSuggestGapsForText(text);
          if (ai?.text_with_gaps) text = ai.text_with_gaps;
          if (!firstAiInstruction && ai?.instruction) firstAiInstruction = ai.instruction;
          if (ai?.instruction) instructionText = ai.instruction;
        } else {
          // Auto-wrap bare ___ into {{___}} for gap detection
          if (!/\{\{.+?\}\}/.test(text) && /_{3,}/.test(text)) {
            text = text.replace(/_{3,}/g, '{{___}}');
          }
        }

        processedExercises.push({ ...exercise, text, instruction: instructionText });
      }

      setBlocks(prev => {
        const index = prev.findIndex(b => b.id === ocrTargetBlockId);
        if (index === -1) return prev;

        const builtBlocks: Block[] = processedExercises.map((exercise, i) => ({
          type: 'mechanic',
          id: i === 0 ? ocrTargetBlockId : crypto.randomUUID(),
          mechanic: targetBlock.mechanic,
          textBody: exercise.text,
          gaps: extractGapsFromText(exercise.text),
          gapDisplayMode: targetBlock.gapDisplayMode,
          globalDropdownOptions: targetBlock.globalDropdownOptions,
          mcQuestions: [],
          matchPairs: [],
          wordOrderSentences: [],
        }));

        return [...prev.slice(0, index), ...builtBlocks, ...prev.slice(index + 1)];
      });

      if (!title.trim()) {
        const first = processedExercises[0];
        const last = processedExercises[processedExercises.length - 1];
        setTitle(processedExercises.length > 1 ? `Упражнения ${first.number}–${last.number}` : `Упражнение ${first.number}`);
      }
      if (!instruction.trim() && firstAiInstruction) setInstruction(firstAiInstruction);

      clearOcrState();
      toast({ title: `Создано ${processedExercises.length} отдельных заданий ✅` });
    } catch (err: any) {
      toast({ title: 'Ошибка обработки OCR', description: err.message, variant: 'destructive' });
    }
    setOcrAiProcessing(false);
  };

  /* ── AI suggest gaps ────────────────────────────────────── */
  const handleAiSuggest = async (blockId: string) => {
    const block = blocks.find(b => b.id === blockId) as MechanicBlock | undefined;
    if (!block?.textBody?.trim()) { toast({ title: 'Нет текста', variant: 'destructive' }); return; }
    setAiLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('suggest-gaps', { body: { text: block.textBody } });
      if (error) throw error;
      if (data.error) throw new Error(data.error);
      if (!title.trim() && data.title) setTitle(data.title);
      if (!instruction.trim() && data.instruction) setInstruction(data.instruction);
      const newText = data.text_with_gaps || block.textBody;
      const regex = /\{\{(.+?)\}\}/g;
      const newGaps: GapData[] = [];
      let match;
      while ((match = regex.exec(newText)) !== null) {
        newGaps.push({ id: crypto.randomUUID(), word: match[1].trim(), accepted: [], hint: '' });
      }
      updateMechanicBlock(blockId, { textBody: newText, gaps: newGaps });
      toast({ title: `ИИ предложил ${data.gap_count || newGaps.length} пропусков ✨` });
    } catch (err: any) {
      toast({ title: 'Ошибка ИИ', description: err.message, variant: 'destructive' });
    }
    setAiLoading(false);
  };

  const handleAiAnswers = async (blockId: string) => {
    const block = blocks.find(b => b.id === blockId) as MechanicBlock | undefined;
    if (!block?.gaps?.length) return;
    setAiAnswersLoading(blockId);
    try {
      const { data, error } = await supabase.functions.invoke('suggest-answers', {
        body: { gaps: block.gaps, text: block.textBody, instruction },
      });
      if (error) throw error;
      if (data.error) throw new Error(data.error);
      const answers = data.answers as { index: number; accepted: string[]; hint: string }[];
      const updatedGaps = (block.gaps || []).map((g, i) => {
        const ai = answers.find(a => a.index === i);
        if (!ai) return g;
        return { ...g, accepted: [...new Set([...g.accepted, ...ai.accepted].filter(Boolean))], hint: g.hint || ai.hint };
      });
      updateMechanicBlock(blockId, { gaps: updatedGaps });
      toast({ title: 'ИИ добавил ответы ✨' });
    } catch (err: any) {
      toast({ title: 'Ошибка ИИ', description: err.message, variant: 'destructive' });
    }
    setAiAnswersLoading(null);
  };

  /* ── Audio upload ───────────────────────────────────────── */
  const handleAudioSelect = (blockId: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('audio/')) { toast({ title: 'Выберите аудиофайл', variant: 'destructive' }); return; }
    if (file.size > 50 * 1024 * 1024) { toast({ title: 'Макс. 50 МБ', variant: 'destructive' }); return; }
    const url = URL.createObjectURL(file);
    setPendingAudioFile({ blockId, file, previewUrl: url });
    // Temporarily set the preview URL
    updateMechanicBlock(blockId, { audioUrl: url });
  };

  const uploadAudio = async (file: File): Promise<string | null> => {
    if (!user) return null;
    const ext = file.name.split('.').pop() || 'mp3';
    const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from('audio-files').upload(path, file, { contentType: file.type });
    if (error) { toast({ title: 'Ошибка загрузки аудио', description: error.message, variant: 'destructive' }); return null; }
    const { data: urlData } = supabase.storage.from('audio-files').getPublicUrl(path);
    return urlData.publicUrl;
  };

  /* ── Gap helpers ────────────────────────────────────────── */
  const parseGapsForBlock = (block: MechanicBlock) => {
    if (!block.textBody) return [];
    // Auto-convert bare ___ to {{___}} if no {{}} found
    let text = block.textBody;
    if (!/\{\{.+?\}\}/.test(text) && /_{3,}/.test(text)) {
      text = text.replace(/_{3,}/g, '{{___}}');
      updateMechanicBlock(block.id, { textBody: text });
    }
    const regex = /\{\{(.+?)\}\}/g;
    const newGaps: GapData[] = [];
    let match;
    let idx = 0;
    while ((match = regex.exec(text)) !== null) {
      const word = match[1].trim();
      const existing = (block.gaps || []).find(g => g.word === word) || (block.gaps || [])[idx];
      newGaps.push(existing ? { ...existing, word } : { id: crypto.randomUUID(), word, accepted: [], hint: '' });
      idx++;
    }
    return newGaps;
  };

  /* ── MC helpers ─────────────────────────────────────────── */
  const addMcQuestion = (blockId: string) => {
    updateMechanicBlock(blockId, {
      mcQuestions: [...((blocks.find(b => b.id === blockId) as MechanicBlock)?.mcQuestions || []), {
        id: crypto.randomUUID(), question: '', options: [
          { id: crypto.randomUUID(), text: '', isCorrect: true },
          { id: crypto.randomUUID(), text: '', isCorrect: false },
          { id: crypto.randomUUID(), text: '', isCorrect: false },
        ],
      }],
    });
  };

  /* ── Save ───────────────────────────────────────────────── */
  const handleSave = async () => {
    if (!user || !title.trim()) { toast({ title: 'Заполните название', variant: 'destructive' }); return; }
    if (blocks.length === 0) { toast({ title: 'Добавьте хотя бы один блок', variant: 'destructive' }); return; }

    setSaving(true);

    // Upload pending audio
    if (pendingAudioFile) {
      const url = await uploadAudio(pendingAudioFile.file);
      if (url) {
        updateMechanicBlock(pendingAudioFile.blockId, { audioUrl: url });
        // Update in current blocks array for save
        const blockIdx = blocks.findIndex(b => b.id === pendingAudioFile.blockId);
        if (blockIdx !== -1 && blocks[blockIdx].type === 'mechanic') {
          (blocks[blockIdx] as MechanicBlock).audioUrl = url;
        }
      }
      setPendingAudioFile(null);
    }

    // Determine primary task type from first mechanic block
    const firstMechanic = blocks.find(b => b.type === 'mechanic') as MechanicBlock | undefined;
    const primaryTaskType = firstMechanic?.mechanic || 'fill_gaps';

    // Build settings_json with blocks
    const blocksForSave = blocks.map(b => {
      if (b.type === 'text') return { type: 'text', id: b.id, content: b.content };
      const mb = b as MechanicBlock;
      return {
        type: 'mechanic', id: mb.id, mechanic: mb.mechanic,
        textBody: mb.textBody, audioUrl: mb.audioUrl,
        gaps: mb.gaps, mcQuestions: mb.mcQuestions,
        matchPairs: mb.matchPairs, wordOrderSentences: mb.wordOrderSentences,
      };
    });

    const payload: Record<string, any> = {
      teacher_id: user.id, title: title.trim(), instruction: instruction.trim() || null,
      text_body: firstMechanic?.textBody || null,
      task_type: primaryTaskType as any,
      audio_url: firstMechanic?.audioUrl || null,
      settings_json: { blocks: blocksForSave },
    };

    let assignmentId: string;
    if (isEdit) {
      const { error } = await supabase.from('assignments').update(payload).eq('id', editId);
      if (error) { toast({ title: 'Ошибка', description: error.message, variant: 'destructive' }); setSaving(false); return; }
      assignmentId = editId!;
      await supabase.from('gaps').delete().eq('assignment_id', assignmentId);
    } else {
      const { data: assignment, error } = await supabase.from('assignments').insert({ ...payload, status: 'draft' as const } as any).select().single();
      if (error || !assignment) { toast({ title: 'Ошибка', description: error?.message, variant: 'destructive' }); setSaving(false); return; }
      assignmentId = (assignment as any).id;
    }

    // Insert gaps from all mechanic blocks
    const gapInserts: any[] = [];
    let gapOrder = 0;
    for (const block of blocks) {
      if (block.type !== 'mechanic') continue;
      const mb = block as MechanicBlock;
      if (mb.mechanic === 'fill_gaps' || mb.mechanic === 'listening') {
        const regex = /\{\{(.+?)\}\}/g;
        let match;
        while ((match = regex.exec(mb.textBody || '')) !== null) {
          const word = match[1].trim();
          const existing = (mb.gaps || []).find(g => g.word === word);
          gapOrder++;
          gapInserts.push({
            assignment_id: assignmentId, gap_order: gapOrder,
            correct_answer: word, accepted_answers: existing?.accepted?.length ? existing.accepted : [],
            hint_text: existing?.hint || null, check_mode: 'case_insensitive',
            placeholder_text: `Пропуск ${gapOrder}`,
          });
        }
      } else if (mb.mechanic === 'multiple_choice') {
        (mb.mcQuestions || []).forEach(q => {
          gapOrder++;
          gapInserts.push({
            assignment_id: assignmentId, gap_order: gapOrder,
            correct_answer: q.options.find(o => o.isCorrect)?.text || '',
            accepted_answers: [], hint_text: null, check_mode: 'exact',
            placeholder_text: q.question,
          });
        });
      } else if (mb.mechanic === 'matching') {
        (mb.matchPairs || []).forEach(p => {
          gapOrder++;
          gapInserts.push({
            assignment_id: assignmentId, gap_order: gapOrder,
            correct_answer: p.right, accepted_answers: [], hint_text: null,
            check_mode: 'exact', placeholder_text: p.left,
          });
        });
      } else if (mb.mechanic === 'word_order') {
        (mb.wordOrderSentences || []).forEach(s => {
          gapOrder++;
          gapInserts.push({
            assignment_id: assignmentId, gap_order: gapOrder,
            correct_answer: s.correct, accepted_answers: [], hint_text: null,
            check_mode: 'exact', placeholder_text: `Предложение ${gapOrder}`,
          });
        });
      }
    }

    if (gapInserts.length > 0) await supabase.from('gaps').insert(gapInserts);
    toast({ title: isEdit ? 'Задание обновлено! ✨' : 'Задание создано! ✨' });
    // Stay on edit page — update URL if new assignment
    if (!isEdit) {
      navigate(`/edit/${assignmentId}`, { replace: true });
    }
    setSaving(false);
  };

  /* ── Preview ────────────────────────────────────────────── */
  const enterPreview = () => {
    // Parse all gaps before preview
    setBlocks(prev => prev.map(b => {
      if (b.type !== 'mechanic') return b;
      const mb = b as MechanicBlock;
      if (mb.mechanic === 'fill_gaps' || mb.mechanic === 'listening') {
        return { ...mb, gaps: parseGapsForBlock(mb) };
      }
      return b;
    }));
    // Shuffle words for word order
    const shuffled: Record<string, string[]> = {};
    blocks.forEach(b => {
      if (b.type !== 'mechanic') return;
      const mb = b as MechanicBlock;
      if (mb.mechanic === 'word_order') {
        (mb.wordOrderSentences || []).forEach(s => {
          const words = s.correct.split(/\s+/).filter(Boolean);
          shuffled[s.id] = [...words].sort(() => Math.random() - 0.5).map((w, i) => `${w}__${i}`);
        });
      }
    });
    setPreviewShuffledWords(shuffled);
    setPreviewAnswers({}); setPreviewResults(null);
    setPreviewMcAnswers({}); setPreviewMatchAnswers({}); setPreviewWordOrder({});
    setPreview(true);
  };

  const checkPreview = () => {
    const results: Record<string, boolean> = {};
    blocks.forEach(b => {
      if (b.type !== 'mechanic') return;
      const mb = b as MechanicBlock;
      if (mb.mechanic === 'fill_gaps' || mb.mechanic === 'listening') {
        (mb.gaps || []).forEach(g => {
          const ans = (previewAnswers[g.id] || '').trim().toLowerCase();
          results[g.id] = ans === g.word.toLowerCase() || g.accepted.map(a => a.toLowerCase()).includes(ans);
        });
      }
      if (mb.mechanic === 'multiple_choice') {
        (mb.mcQuestions || []).forEach(q => {
          const selected = previewMcAnswers[q.id];
          const correctOpt = q.options.find(o => o.isCorrect);
          results[q.id] = selected === correctOpt?.id;
        });
      }
      if (mb.mechanic === 'matching') {
        (mb.matchPairs || []).forEach(p => {
          results[p.id] = (previewMatchAnswers[p.id] || '').trim().toLowerCase() === p.right.trim().toLowerCase();
        });
      }
      if (mb.mechanic === 'word_order') {
        (mb.wordOrderSentences || []).forEach(s => {
          const current = (previewWordOrder[s.id] || []).map(w => w.split('__')[0]).join(' ');
          results[s.id] = current.trim().toLowerCase() === s.correct.trim().toLowerCase();
        });
      }
    });
    setPreviewResults(results);
  };

  /* ── Render preview block ───────────────────────────────── */
  const renderPreviewTextBlock = (block: TextBlock) => (
    <Card key={block.id} className="shadow-card border-0">
      <CardContent className="pt-5 pb-4">
        <div className="prose prose-sm max-w-none text-foreground" dangerouslySetInnerHTML={{ __html: block.content }} />
      </CardContent>
    </Card>
  );

  const renderPreviewMechanic = (block: MechanicBlock) => {
    const isChecked = previewResults !== null;

    if (block.mechanic === 'fill_gaps' || block.mechanic === 'listening') {
      if (!block.textBody) return null;
      const parts = block.textBody.split(/\{\{(.+?)\}\}/g);
      let gapIdx = 0;
      const content = parts.map((part, i) => {
        if (i % 2 === 0) return <span key={i}>{part}</span>;
        const gap = (block.gaps || [])[gapIdx]; gapIdx++;
        if (!gap) return <span key={i}>[?]</span>;
        const isCorrect = previewResults?.[gap.id];
        // Determine if this gap uses dropdown
        const effectiveMode = gap.gapMode || block.gapDisplayMode || 'input';
        const dropdownOpts = gap.gapMode === 'dropdown' && gap.dropdownOptions?.length
          ? gap.dropdownOptions
          : block.globalDropdownOptions?.length ? block.globalDropdownOptions : [];
        // Build options list: correct + accepted + distractors (deduplicated)
        const allOptions = effectiveMode === 'dropdown'
          ? [...new Set([gap.word, ...gap.accepted, ...dropdownOpts].filter(Boolean))].sort(() => Math.random() - 0.5)
          : [];

        if (effectiveMode === 'dropdown') {
          return (
            <span key={i} className="inline-flex items-center mx-1 my-1 align-baseline">
              <select
                className={`h-9 text-sm font-semibold rounded-xl border-2 outline-none transition-all px-2 bg-card ${
                  isChecked ? (isCorrect ? 'border-success bg-success/10 text-foreground' : 'border-destructive bg-destructive/10 text-foreground')
                    : previewAnswers[gap.id]?.trim() ? 'border-primary bg-primary/5 text-foreground' : 'border-border text-foreground'
                }`}
                value={previewAnswers[gap.id] || ''} onChange={e => { setPreviewResults(null); setPreviewAnswers(prev => ({ ...prev, [gap.id]: e.target.value })); }}
                disabled={isChecked}
              >
                <option value="">—</option>
                {allOptions.map((opt, oi) => <option key={oi} value={opt}>{opt}</option>)}
              </select>
              {isChecked && !isCorrect && <span className="text-xs text-success ml-1.5 font-bold">{gap.word}</span>}
            </span>
          );
        }

        return (
          <span key={i} className="inline-flex items-center mx-1 my-1 align-baseline">
            <input
              className={`w-28 sm:w-32 h-9 text-center text-sm font-semibold rounded-xl border-2 outline-none transition-all px-2 ${
                isChecked ? (isCorrect ? 'border-success bg-success/10 text-foreground' : 'border-destructive bg-destructive/10 text-foreground')
                  : previewAnswers[gap.id]?.trim() ? 'border-primary bg-primary/5 text-foreground' : 'border-border bg-card text-foreground'
              }`}
              value={previewAnswers[gap.id] || ''} onChange={e => { setPreviewResults(null); setPreviewAnswers(prev => ({ ...prev, [gap.id]: e.target.value })); }}
              disabled={isChecked}
            />
            {isChecked && !isCorrect && <span className="text-xs text-success ml-1.5 font-bold">{gap.word}</span>}
          </span>
        );
      });

      return (
        <Card key={block.id} className="shadow-card border-0">
          {block.mechanic === 'listening' && block.audioUrl && (
            <>
              <div className="gradient-warm p-1" />
              <CardContent className="pt-4 pb-2">
                <audio controls src={block.audioUrl} className="w-full h-10" />
              </CardContent>
            </>
          )}
          <CardContent className="pt-5 pb-4">
            <div className="text-foreground leading-loose text-lg whitespace-pre-wrap">{content}</div>
          </CardContent>
        </Card>
      );
    }

    if (block.mechanic === 'multiple_choice') {
      return (
        <div key={block.id} className="space-y-4">
          {(block.mcQuestions || []).map((q, qi) => {
            const selected = previewMcAnswers[q.id];
            return (
              <Card key={q.id} className="shadow-card border-0">
                <CardContent className="pt-5 pb-4">
                  <p className="font-display font-bold text-foreground mb-3"><span className="text-primary mr-2">{qi + 1}.</span>{q.question || '...'}</p>
                  <div className="space-y-2">
                    {q.options.map(opt => {
                      const isSelected = selected === opt.id;
                      let cls = 'border-border bg-card hover:border-primary/40';
                      if (isChecked && opt.isCorrect) cls = 'border-success bg-success/10';
                      else if (isChecked && isSelected && !opt.isCorrect) cls = 'border-destructive bg-destructive/10';
                      else if (isSelected) cls = 'border-primary bg-primary/5';
                      return (
                        <button key={opt.id} onClick={() => { if (!isChecked) setPreviewMcAnswers(prev => ({ ...prev, [q.id]: opt.id })); }}
                          className={`w-full text-left p-3 rounded-xl border-2 transition-all ${cls}`}>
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
    }

    if (block.mechanic === 'matching') {
      const shuffled = [...(block.matchPairs || [])].sort(() => Math.random() - 0.5);
      return (
        <Card key={block.id} className="shadow-card border-0">
          <CardContent className="pt-5 pb-4 space-y-3">
            {(block.matchPairs || []).map(pair => {
              const isCorrect = previewResults?.[pair.id];
              return (
                <div key={pair.id} className={`flex items-center gap-3 p-3 rounded-xl border-2 transition-all ${
                  isChecked ? (isCorrect ? 'border-success bg-success/5' : 'border-destructive bg-destructive/5') : 'border-border'
                }`}>
                  <div className="flex-1 p-2 rounded-lg bg-primary/5 text-sm font-medium text-foreground">{pair.left}</div>
                  <ArrowLeftRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  <select className="flex-1 p-2 rounded-lg border border-border bg-card text-sm font-medium text-foreground"
                    value={previewMatchAnswers[pair.id] || ''} onChange={e => setPreviewMatchAnswers(prev => ({ ...prev, [pair.id]: e.target.value }))}
                    disabled={isChecked}>
                    <option value="">Выберите...</option>
                    {shuffled.map(p => <option key={p.id} value={p.right}>{p.right}</option>)}
                  </select>
                  {isChecked && !isCorrect && <span className="text-xs text-success font-bold">{pair.right}</span>}
                </div>
              );
            })}
          </CardContent>
        </Card>
      );
    }

    if (block.mechanic === 'word_order') {
      return (
        <div key={block.id} className="space-y-6">
          {(block.wordOrderSentences || []).map((s, i) => {
            const allWordIds = previewShuffledWords[s.id] || [];
            const placed = previewWordOrder[s.id] || [];
            const remaining = allWordIds.filter(wid => !placed.includes(wid));
            const isCorrect = previewResults?.[s.id];
            return (
              <Card key={s.id} className={`shadow-card border-0 ${isChecked ? (isCorrect ? 'ring-2 ring-success' : 'ring-2 ring-destructive') : ''}`}>
                <CardContent className="pt-5 pb-4">
                  <p className="text-xs text-muted-foreground mb-2 font-display font-semibold">Предложение {i + 1}</p>
                  <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => {
                    const { active, over } = event;
                    if (!over || active.id === over.id) return;
                    setPreviewWordOrder(prev => {
                      const current = prev[s.id] || [];
                      const oldIdx = current.indexOf(active.id as string);
                      const newIdx = current.indexOf(over.id as string);
                      if (oldIdx === -1 || newIdx === -1) return prev;
                      return { ...prev, [s.id]: arrayMove(current, oldIdx, newIdx) };
                    });
                  }}>
                    <SortableContext items={placed} strategy={horizontalListSortingStrategy}>
                      <div className={`min-h-[48px] p-3 rounded-xl border-2 border-dashed mb-3 flex flex-wrap gap-2 ${
                        isChecked ? (isCorrect ? 'border-success bg-success/5' : 'border-destructive bg-destructive/5') : 'border-primary/30 bg-primary/5'
                      }`}>
                        {placed.length === 0 && <span className="text-muted-foreground text-sm">Перетащите или нажмите...</span>}
                        {placed.map(wid => <SortableWordChip key={wid} id={wid} word={wid.split('__')[0]} />)}
                      </div>
                    </SortableContext>
                  </DndContext>
                  <div className="flex flex-wrap gap-2">
                    {remaining.map(wid => (
                      <button key={wid} disabled={isChecked}
                        onClick={() => setPreviewWordOrder(prev => ({ ...prev, [s.id]: [...(prev[s.id] || []), wid] }))}
                        className="px-3 py-1.5 rounded-lg bg-muted text-foreground text-sm font-medium hover:bg-muted/70 transition-colors">
                        {wid.split('__')[0]}
                      </button>
                    ))}
                  </div>
                  {isChecked && !isCorrect && <p className="text-xs text-success mt-2 font-bold">Правильно: {s.correct}</p>}
                </CardContent>
              </Card>
            );
          })}
        </div>
      );
    }

    return null;
  };

  /* ── Render editor block ────────────────────────────────── */
  const renderTextBlockEditor = (block: TextBlock, idx: number) => (
    <Card key={block.id} className="shadow-card border-0 group relative">
      <BlockToolbar blockId={block.id} idx={idx} total={blocks.length}
        onRemove={removeBlock} onMove={moveBlock} onDuplicate={duplicateBlock} />
      <CardContent className="pt-4 pb-3">
        <div className="flex items-center gap-2 mb-2">
          <Type className="w-4 h-4 text-primary" />
          <span className="text-xs font-display font-bold text-primary">Текстовый блок</span>
        </div>
        <RichTextEditor content={block.content} onChange={html => updateBlock(block.id, { content: html })} />
      </CardContent>
    </Card>
  );

  const renderMechanicEditor = (block: MechanicBlock, idx: number) => {
    const mechanicInfo = MECHANIC_TYPES.find(m => m.mode === block.mechanic);
    const Icon = mechanicInfo?.icon || FileText;
    const needsText = block.mechanic === 'fill_gaps' || block.mechanic === 'listening';
    const hasGaps = /\{\{.+?\}\}/.test(block.textBody || '') || /_{3,}/.test(block.textBody || '');

    return (
      <Card key={block.id} className="shadow-card border-0 group relative">
        <div className={`${mechanicInfo?.gradient || 'gradient-primary'} p-0.5 rounded-t-xl`} />
        <BlockToolbar blockId={block.id} idx={idx} total={blocks.length}
          onRemove={removeBlock} onMove={moveBlock} onDuplicate={duplicateBlock} />
        <CardContent className="pt-4 pb-3 space-y-3">
          <div className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-lg ${mechanicInfo?.gradient || 'gradient-primary'} flex items-center justify-center`}>
              <Icon className="w-4 h-4 text-primary-foreground" />
            </div>
            <span className="font-display font-bold text-foreground text-sm">{mechanicInfo?.label || block.mechanic}</span>
          </div>

          {/* Listening: audio upload */}
          {block.mechanic === 'listening' && (
            <div>
              <input ref={block.id === activeBlockId ? audioInputRef : undefined} type="file" accept="audio/*" className="hidden"
                onChange={handleAudioSelect(block.id)} id={`audio-${block.id}`} />
              {block.audioUrl ? (
                <div className="flex items-center gap-2 p-2 bg-muted/50 rounded-xl">
                  <Headphones className="w-4 h-4 text-accent" />
                  <audio controls src={block.audioUrl} className="flex-1 h-8" />
                  <Button variant="ghost" size="icon" className="w-7 h-7" onClick={() => { updateMechanicBlock(block.id, { audioUrl: undefined }); setPendingAudioFile(null); }}>
                    <X className="w-3 h-3" />
                  </Button>
                </div>
              ) : (
                <Button variant="outline" size="sm" onClick={() => { setActiveBlockId(block.id); document.getElementById(`audio-${block.id}`)?.click(); }}>
                  <Headphones className="w-4 h-4 mr-1" /> Загрузить аудио
                </Button>
              )}
            </div>
          )}

          {/* Fill gaps / Listening: text + OCR + AI */}
          {needsText && (
            <>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => handleAiSuggest(block.id)} disabled={aiLoading || !block.textBody?.trim()}>
                  {aiLoading ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Sparkles className="w-3 h-3 mr-1" />} ИИ-пропуски
                </Button>
                <label className="cursor-pointer">
                  <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoSelect(block.id)} />
                  <Button variant="outline" size="sm" asChild><span><Camera className="w-3 h-3 mr-1" /> Из файла</span></Button>
                </label>
              </div>

              {ocrImagePreview && ocrTargetBlockId === block.id && (
                <div className="space-y-3 p-3 bg-muted/50 rounded-xl border border-border">
                  <div className="flex gap-2 items-center">
                    <img src={ocrImagePreview} alt="OCR preview" className="w-16 h-16 object-cover rounded-lg" />
                    {!ocrResult ? (
                      <Button variant="hero" size="sm" onClick={handleOcrProcess} disabled={ocrProcessing || ocrAiProcessing}>
                        {ocrProcessing ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
                        {ocrProcessing ? 'Распознавание...' : 'Распознать'}
                      </Button>
                    ) : (
                      <div className="text-xs text-muted-foreground">
                        Найдено упражнений: <span className="font-semibold text-foreground">{ocrResult.exercises?.length || 0}</span>
                        {' · '}
                        Уверенность: <span className="font-semibold text-foreground">{Math.round((ocrResult.confidence || 0) * 100)}%</span>
                      </div>
                    )}
                    <Button variant="ghost" size="sm" className="ml-auto" onClick={clearOcrState}><X className="w-3 h-3" /></Button>
                  </div>

                  {ocrResult && (
                    <div className="space-y-3">
                      <p className="text-xs text-muted-foreground">Выберите, как создать задание из OCR-результата:</p>

                      <label className="flex items-center gap-2 p-2 rounded-lg border border-border bg-card cursor-pointer">
                        <Checkbox checked={ocrUseAiAnswers} onCheckedChange={(v) => setOcrUseAiAnswers(v === true)} />
                        <span className="text-xs text-foreground">Добавить правильные ответы с помощью ИИ</span>
                      </label>

                      {ocrAiProcessing && (
                        <div className="flex items-center gap-2 p-2 rounded-lg border border-border bg-card text-xs text-foreground">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          ИИ обрабатывает текст...
                        </div>
                      )}

                      {!ocrAiProcessing && (
                        <div className="grid gap-2 sm:grid-cols-2">
                          <Button variant="hero" size="sm" onClick={applyOcrAsSeparateAssignments}>
                            📋 {(ocrResult.exercises?.length || 1)} отдельных заданий
                          </Button>
                          <Button variant="outline" size="sm" onClick={applyOcrAsOneAssignment}>
                            Одно задание из всего текста
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <Textarea
                placeholder="She {{goes}} to school every day. Оберните слова в {{двойные скобки}}"
                value={block.textBody || ''}
                onChange={e => updateMechanicBlock(block.id, { textBody: e.target.value })}
                className="min-h-[120px] font-mono text-sm"
              />

              {hasGaps && (
                <Button variant="outline" size="sm" onClick={() => {
                  const gaps = parseGapsForBlock(block);
                  updateMechanicBlock(block.id, { gaps });
                }}><Plus className="w-3 h-3 mr-1" /> Обнаружить пропуски</Button>
              )}

              {(block.gaps || []).length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="font-display font-semibold text-xs text-foreground">Пропуски ({block.gaps!.length})</h4>
                    <Button variant="outline" size="sm" onClick={() => handleAiAnswers(block.id)} disabled={aiAnswersLoading === block.id}>
                      {aiAnswersLoading === block.id ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Wand2 className="w-3 h-3 mr-1" />} ИИ-ответы
                    </Button>
                  </div>

                  {/* Global gap display mode */}
                  <div className="p-2 bg-muted/30 rounded-lg space-y-2">
                    <div className="flex items-center gap-2">
                      <Label className="text-xs font-display whitespace-nowrap">Режим для всех:</Label>
                      <Select value={block.gapDisplayMode || 'input'} onValueChange={(v: 'input' | 'dropdown') => updateMechanicBlock(block.id, { gapDisplayMode: v })}>
                        <SelectTrigger className="h-7 text-xs w-40"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="input">Ввод текста</SelectItem>
                          <SelectItem value="dropdown">Выпадающий список</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {(block.gapDisplayMode === 'dropdown') && (
                      <Input placeholder="Общие варианты для всех (через запятую)" value={(block.globalDropdownOptions || []).join(', ')}
                        onChange={e => updateMechanicBlock(block.id, { globalDropdownOptions: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })}
                        className="text-xs h-7" />
                    )}
                  </div>

                  {block.gaps!.map((g, i) => (
                    <GapEditor key={g.id} gap={g} index={i} block={block}
                      onUpdate={(updatedGaps) => updateMechanicBlock(block.id, { gaps: updatedGaps })} />
                  ))}
                </div>
              )}
            </>
          )}

          {/* Multiple choice */}
          {block.mechanic === 'multiple_choice' && (
            <div className="space-y-3">
              {/* Из файла for MC */}
              <label className="cursor-pointer inline-block">
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoSelect(block.id)} />
                <Button variant="outline" size="sm" asChild><span><Camera className="w-3 h-3 mr-1" /> Из файла</span></Button>
              </label>
              {ocrImagePreview && ocrTargetBlockId === block.id && (
                <div className="space-y-2 p-3 bg-muted/50 rounded-xl border border-border">
                  <div className="flex gap-2 items-center">
                    <img src={ocrImagePreview} alt="OCR" className="w-12 h-12 object-cover rounded-lg" />
                    {!ocrResult ? (
                      <Button variant="hero" size="sm" onClick={handleOcrProcess} disabled={ocrProcessing}>{ocrProcessing ? 'Распознаю...' : 'Распознать'}</Button>
                    ) : (
                      <p className="text-xs text-muted-foreground">Текст распознан. Используйте как справку для создания вопросов.</p>
                    )}
                    <Button variant="ghost" size="sm" className="ml-auto" onClick={clearOcrState}><X className="w-3 h-3" /></Button>
                  </div>
                  {ocrResult && (
                    <div className="p-2 bg-card rounded-lg text-xs text-foreground whitespace-pre-wrap max-h-[150px] overflow-y-auto">{ocrResult.full_text}</div>
                  )}
                </div>
              )}
              {(block.mcQuestions || []).map((q, qi) => (
                <div key={q.id} className="p-3 bg-muted/30 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-display font-bold text-primary">Вопрос {qi + 1}</span>
                    <Button variant="ghost" size="icon" className="w-6 h-6" onClick={() => {
                      updateMechanicBlock(block.id, { mcQuestions: (block.mcQuestions || []).filter(x => x.id !== q.id) });
                    }}><Trash2 className="w-3 h-3" /></Button>
                  </div>
                  <Input placeholder="Текст вопроса" value={q.question} className="font-semibold text-sm"
                    onChange={e => {
                      const upd = (block.mcQuestions || []).map(x => x.id === q.id ? { ...x, question: e.target.value } : x);
                      updateMechanicBlock(block.id, { mcQuestions: upd });
                    }} />
                  {q.options.map(opt => (
                    <div key={opt.id} className="flex items-center gap-2">
                      <button onClick={() => {
                        const upd = (block.mcQuestions || []).map(x => x.id !== q.id ? x : { ...x, options: x.options.map(o => ({ ...o, isCorrect: o.id === opt.id })) });
                        updateMechanicBlock(block.id, { mcQuestions: upd });
                      }}
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${opt.isCorrect ? 'border-success bg-success text-primary-foreground' : 'border-border'}`}>
                        {opt.isCorrect && <span className="text-[10px]">✓</span>}
                      </button>
                      <Input placeholder="Вариант" value={opt.text} className="text-sm h-8 flex-1"
                        onChange={e => {
                          const upd = (block.mcQuestions || []).map(x => x.id !== q.id ? x : { ...x, options: x.options.map(o => o.id === opt.id ? { ...o, text: e.target.value } : o) });
                          updateMechanicBlock(block.id, { mcQuestions: upd });
                        }} />
                      {q.options.length > 2 && (
                        <Button variant="ghost" size="icon" className="w-6 h-6" onClick={() => {
                          const upd = (block.mcQuestions || []).map(x => {
                            if (x.id !== q.id) return x;
                            const filtered = x.options.filter(o => o.id !== opt.id);
                            if (!filtered.some(o => o.isCorrect)) filtered[0].isCorrect = true;
                            return { ...x, options: filtered };
                          });
                          updateMechanicBlock(block.id, { mcQuestions: upd });
                        }}><X className="w-3 h-3" /></Button>
                      )}
                    </div>
                  ))}
                  {q.options.length < 6 && (
                    <Button variant="ghost" size="sm" className="text-xs" onClick={() => {
                      const upd = (block.mcQuestions || []).map(x => x.id !== q.id ? x : { ...x, options: [...x.options, { id: crypto.randomUUID(), text: '', isCorrect: false }] });
                      updateMechanicBlock(block.id, { mcQuestions: upd });
                    }}><Plus className="w-3 h-3 mr-1" /> Вариант</Button>
                  )}
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={() => addMcQuestion(block.id)} className="w-full">
                <Plus className="w-3 h-3 mr-1" /> Добавить вопрос
              </Button>
            </div>
          )}

          {/* Matching */}
          {block.mechanic === 'matching' && (
            <div className="space-y-2">
              <label className="cursor-pointer inline-block">
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoSelect(block.id)} />
                <Button variant="outline" size="sm" asChild><span><Camera className="w-3 h-3 mr-1" /> Из файла</span></Button>
              </label>
              {ocrImagePreview && ocrTargetBlockId === block.id && (
                <div className="space-y-2 p-3 bg-muted/50 rounded-xl border border-border">
                  <div className="flex gap-2 items-center">
                    <img src={ocrImagePreview} alt="OCR" className="w-12 h-12 object-cover rounded-lg" />
                    {!ocrResult ? (
                      <Button variant="hero" size="sm" onClick={handleOcrProcess} disabled={ocrProcessing}>{ocrProcessing ? 'Распознаю...' : 'Распознать'}</Button>
                    ) : (
                      <p className="text-xs text-muted-foreground">Текст распознан. Используйте как справку.</p>
                    )}
                    <Button variant="ghost" size="sm" className="ml-auto" onClick={clearOcrState}><X className="w-3 h-3" /></Button>
                  </div>
                  {ocrResult && (
                    <div className="p-2 bg-card rounded-lg text-xs text-foreground whitespace-pre-wrap max-h-[150px] overflow-y-auto">{ocrResult.full_text}</div>
                  )}
                </div>
              )}
              {(block.matchPairs || []).map((pair, i) => (
                <div key={pair.id} className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full gradient-warm flex items-center justify-center text-[10px] font-bold text-primary-foreground shrink-0">{i + 1}</span>
                  <Input placeholder="Левая" value={pair.left} className="flex-1 text-sm h-8"
                    onChange={e => {
                      const upd = (block.matchPairs || []).map(p => p.id === pair.id ? { ...p, left: e.target.value } : p);
                      updateMechanicBlock(block.id, { matchPairs: upd });
                    }} />
                  <ArrowLeftRight className="w-3 h-3 text-muted-foreground shrink-0" />
                  <Input placeholder="Правая" value={pair.right} className="flex-1 text-sm h-8"
                    onChange={e => {
                      const upd = (block.matchPairs || []).map(p => p.id === pair.id ? { ...p, right: e.target.value } : p);
                      updateMechanicBlock(block.id, { matchPairs: upd });
                    }} />
                  <Button variant="ghost" size="icon" className="w-6 h-6" onClick={() => {
                    updateMechanicBlock(block.id, { matchPairs: (block.matchPairs || []).filter(p => p.id !== pair.id) });
                  }}><Trash2 className="w-3 h-3" /></Button>
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={() => {
                updateMechanicBlock(block.id, { matchPairs: [...(block.matchPairs || []), { id: crypto.randomUUID(), left: '', right: '' }] });
              }} className="w-full"><Plus className="w-3 h-3 mr-1" /> Добавить пару</Button>
            </div>
          )}

          {/* Word order */}
          {block.mechanic === 'word_order' && (
            <div className="space-y-2">
              <label className="cursor-pointer inline-block">
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoSelect(block.id)} />
                <Button variant="outline" size="sm" asChild><span><Camera className="w-3 h-3 mr-1" /> Из файла</span></Button>
              </label>
              {ocrImagePreview && ocrTargetBlockId === block.id && (
                <div className="space-y-2 p-3 bg-muted/50 rounded-xl border border-border">
                  <div className="flex gap-2 items-center">
                    <img src={ocrImagePreview} alt="OCR" className="w-12 h-12 object-cover rounded-lg" />
                    {!ocrResult ? (
                      <Button variant="hero" size="sm" onClick={handleOcrProcess} disabled={ocrProcessing}>{ocrProcessing ? 'Распознаю...' : 'Распознать'}</Button>
                    ) : (
                      <p className="text-xs text-muted-foreground">Текст распознан. Используйте как справку.</p>
                    )}
                    <Button variant="ghost" size="sm" className="ml-auto" onClick={clearOcrState}><X className="w-3 h-3" /></Button>
                  </div>
                  {ocrResult && (
                    <div className="p-2 bg-card rounded-lg text-xs text-foreground whitespace-pre-wrap max-h-[150px] overflow-y-auto">{ocrResult.full_text}</div>
                  )}
                </div>
              )}
              <p className="text-xs text-muted-foreground">Слова будут перемешаны, ученик расставит их</p>
              {(block.wordOrderSentences || []).map((s, i) => (
                <div key={s.id} className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full gradient-hero flex items-center justify-center text-[10px] font-bold text-primary-foreground shrink-0">{i + 1}</span>
                  <Input placeholder="The cat sits on the mat" value={s.correct} className="flex-1 text-sm h-8"
                    onChange={e => {
                      const upd = (block.wordOrderSentences || []).map(x => x.id === s.id ? { ...x, correct: e.target.value } : x);
                      updateMechanicBlock(block.id, { wordOrderSentences: upd });
                    }} />
                  <Button variant="ghost" size="icon" className="w-6 h-6" onClick={() => {
                    updateMechanicBlock(block.id, { wordOrderSentences: (block.wordOrderSentences || []).filter(x => x.id !== s.id) });
                  }}><Trash2 className="w-3 h-3" /></Button>
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={() => {
                updateMechanicBlock(block.id, { wordOrderSentences: [...(block.wordOrderSentences || []), { id: crypto.randomUUID(), correct: '' }] });
              }} className="w-full"><Plus className="w-3 h-3 mr-1" /> Добавить предложение</Button>
            </div>
          )}
        </CardContent>
      </Card>
    );
  };

  const canPreview = blocks.some(b => {
    if (b.type === 'text') return b.content.trim().length > 0;
    const mb = b as MechanicBlock;
    if (mb.mechanic === 'fill_gaps' || mb.mechanic === 'listening') return /\{\{.+?\}\}/.test(mb.textBody || '');
    if (mb.mechanic === 'multiple_choice') return (mb.mcQuestions || []).length > 0;
    if (mb.mechanic === 'matching') return (mb.matchPairs || []).length >= 2;
    if (mb.mechanic === 'word_order') return (mb.wordOrderSentences || []).length > 0;
    return false;
  });

  if (editLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-background"><div className="w-8 h-8 rounded-xl gradient-primary animate-bounce" /></div>;
  }

  return (
    <div className="min-h-screen bg-background safe-bottom">
      <header className="border-b border-border/50 bg-card/80 backdrop-blur-xl sticky top-0 z-20">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Button variant="ghost" size="icon" className="shrink-0" onClick={() => navigate(isEdit ? '/assignments' : '/')}><ArrowLeft className="w-4 h-4" /></Button>
            <h1 className="text-sm sm:text-lg font-display font-extrabold text-foreground truncate">{preview ? '👁 Предпросмотр' : isEdit ? '✏️ Редактирование' : '✏️ Конструктор'}</h1>
          </div>
          <div className="flex gap-2">
            {canPreview && (
              <Button variant={preview ? 'default' : 'outline'} size="sm"
                onClick={() => { if (preview) { setPreview(false); setPreviewResults(null); } else enterPreview(); }}>
                {preview ? <><EyeOff className="w-4 h-4 mr-1" /> Редактор</> : <><Eye className="w-4 h-4 mr-1" /> Превью</>}
              </Button>
            )}
            {!preview && (
              <Button variant="hero" size="sm" onClick={handleSave} disabled={saving}>
                <Save className="w-4 h-4 mr-1" /> {saving ? 'Сохраняю...' : isEdit ? 'Обновить' : 'Сохранить'}
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-4 sm:py-6 max-w-3xl">
        {preview ? (
          <div className="space-y-4">
            <Card className="shadow-card border-0">
              <CardContent className="pt-6 pb-4">
                <h2 className="text-xl font-display font-bold text-foreground mb-1">{title || 'Без названия'}</h2>
                {instruction && <p className="text-muted-foreground italic text-sm">{instruction}</p>}
              </CardContent>
            </Card>
            {blocks.map(b => b.type === 'text' ? renderPreviewTextBlock(b) : renderPreviewMechanic(b as MechanicBlock))}
            {!previewResults && (
              <Button variant="hero" size="lg" className="w-full" onClick={checkPreview}>Проверить ответы</Button>
            )}
            {previewResults && (
              <Button variant="outline" className="w-full" onClick={() => {
                setPreviewResults(null); setPreviewAnswers({});
                setPreviewMcAnswers({}); setPreviewMatchAnswers({}); setPreviewWordOrder({});
              }}>Попробовать снова</Button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Title & instruction */}
            <div className="space-y-2">
              <Label className="font-display font-semibold">Название задания</Label>
              <Input placeholder="Present Simple — упражнения" value={title} onChange={e => setTitle(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label className="font-display font-semibold">Инструкция</Label>
              <Input placeholder="Complete the exercises below" value={instruction} onChange={e => setInstruction(e.target.value)} />
            </div>

            {/* Blocks */}
            {blocks.map((block, idx) =>
              block.type === 'text'
                ? renderTextBlockEditor(block, idx)
                : renderMechanicEditor(block as MechanicBlock, idx)
            )}

            {/* Add block */}
            {showAiGenerator ? (
              <Card className="shadow-card border-0 border-l-4 border-l-primary">
                <CardContent className="pt-4 pb-3">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-primary" />
                      <span className="font-display font-bold text-sm text-foreground">ИИ-генератор текста</span>
                    </div>
                    <Button variant="ghost" size="icon" className="w-7 h-7" onClick={() => setShowAiGenerator(false)}><X className="w-4 h-4" /></Button>
                  </div>
                  <AiTextGenerator onGenerate={addAiTextBlock} />
                </CardContent>
              </Card>
            ) : showAddBlock ? (
              <Card className="shadow-card border-0">
                <CardContent className="pt-4 pb-3">
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-display font-bold text-sm text-foreground">Добавить блок</span>
                    <Button variant="ghost" size="icon" className="w-7 h-7" onClick={() => setShowAddBlock(false)}><X className="w-4 h-4" /></Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mb-3">
                    <button onClick={addTextBlock}
                      className="flex items-center gap-2 p-3 rounded-xl border-2 border-border bg-card hover:border-primary/40 transition-all">
                      <Type className="w-5 h-5 text-primary" />
                      <div className="text-left">
                        <p className="font-display font-bold text-foreground text-xs">Текст</p>
                        <p className="text-[10px] text-muted-foreground">С форматированием</p>
                      </div>
                    </button>
                    <button onClick={() => { setShowAddBlock(false); setShowAiGenerator(true); }}
                      className="flex items-center gap-2 p-3 rounded-xl border-2 border-border bg-card hover:border-primary/40 transition-all">
                      <Sparkles className="w-5 h-5 text-primary" />
                      <div className="text-left">
                        <p className="font-display font-bold text-foreground text-xs">ИИ-текст</p>
                        <p className="text-[10px] text-muted-foreground">Сгенерировать</p>
                      </div>
                    </button>
                  </div>
                  <p className="text-xs font-display font-semibold text-muted-foreground mb-2">Интерактивные механики</p>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {MECHANIC_TYPES.map(t => (
                      <button key={t.mode} onClick={() => addMechanicBlock(t.mode)}
                        className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl border-2 border-border bg-card hover:border-primary/40 transition-all">
                        <div className={`w-8 h-8 rounded-lg ${t.gradient} flex items-center justify-center`}>
                          <t.icon className="w-4 h-4 text-primary-foreground" />
                        </div>
                        <p className="font-display font-bold text-foreground text-[10px]">{t.label}</p>
                      </button>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : (
              <Button variant="outline" onClick={() => setShowAddBlock(true)} className="w-full border-dashed">
                <Plus className="w-4 h-4 mr-2" /> Добавить блок
              </Button>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

/* ── Block Toolbar ────────────────────────────────────────── */
function BlockToolbar({ blockId, idx, total, onRemove, onMove, onDuplicate }: {
  blockId: string; idx: number; total: number;
  onRemove: (id: string) => void; onMove: (id: string, dir: 'up' | 'down') => void; onDuplicate: (id: string) => void;
}) {
  return (
    <div className="absolute top-2 right-2 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity z-10">
      {idx > 0 && (
        <Button variant="ghost" size="icon" className="w-6 h-6" onClick={() => onMove(blockId, 'up')}><ChevronUp className="w-3 h-3" /></Button>
      )}
      {idx < total - 1 && (
        <Button variant="ghost" size="icon" className="w-6 h-6" onClick={() => onMove(blockId, 'down')}><ChevronDown className="w-3 h-3" /></Button>
      )}
      <Button variant="ghost" size="icon" className="w-6 h-6" onClick={() => onDuplicate(blockId)}><Copy className="w-3 h-3" /></Button>
      <Button variant="ghost" size="icon" className="w-6 h-6 text-destructive" onClick={() => onRemove(blockId)}><Trash2 className="w-3 h-3" /></Button>
    </div>
  );
}
