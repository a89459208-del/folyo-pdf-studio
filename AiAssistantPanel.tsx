import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Copy,
  FileText,
  Languages,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';

type AssistantTab = 'summarize' | 'qa' | 'translate';
type SummaryScope = 'all' | 'page';
type SummaryStyle = 'short' | 'bullets' | 'detailed';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const TARGET_LANGUAGES = [
  { code: 'en', label: 'İngilizce' },
  { code: 'tr', label: 'Türkçe' },
  { code: 'az', label: 'Azerbaycan Türkçesi' },
  { code: 'de', label: 'Almanca' },
  { code: 'fr', label: 'Fransızca' },
  { code: 'es', label: 'İspanyolca' },
  { code: 'ru', label: 'Rusça' },
  { code: 'ar', label: 'Arapça' },
  { code: 'it', label: 'İtalyanca' },
  { code: 'ja', label: 'Japonca' },
];

const QUICK_QUESTIONS = [
  'Bu belgenin ana konusu nedir?',
  'Önemli rakam ve tarihleri listele.',
  'Öne çıkan karar veya öneriler nelerdir?',
];

interface AiAssistantPanelProps {
  open: boolean;
  onClose: () => void;
  docTitle: string;
  allText: string;
  currentPageText: string;
  currentPageNumber: number;
  onAddNoteToPage: (text: string) => void;
  onAddTextBoxToPage: (text: string) => void;
  onCopyText: (text: string) => void;
}

function renderCleanTextBlocks(content: string) {
  const lines = content.split('\n');
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed text-zinc-800 dark:text-zinc-200">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        const cleanLine = line.replace(/\*\*/g, '');
        if (cleanLine.startsWith('- ') || cleanLine.startsWith('* ') || cleanLine.startsWith('• ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-blue-600 dark:text-blue-400 mt-1 text-[10px]" aria-hidden="true">
                ●
              </span>
              <span>{cleanLine.replace(/^[-*•]\s+/, '')}</span>
            </div>
          );
        }
        if (cleanLine.startsWith('### ') || cleanLine.startsWith('## ') || cleanLine.startsWith('# ')) {
          return (
            <p key={idx} className="font-display font-bold text-zinc-900 dark:text-white pt-1.5">
              {cleanLine.replace(/^#+\s+/, '')}
            </p>
          );
        }
        return <p key={idx}>{cleanLine}</p>;
      })}
    </div>
  );
}

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({
  open,
  onClose,
  docTitle,
  allText,
  currentPageText,
  currentPageNumber,
  onAddNoteToPage,
  onAddTextBoxToPage,
  onCopyText,
}) => {
  const [tab, setTab] = useState<AssistantTab>('summarize');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Summarize state
  const [summaryScope, setSummaryScope] = useState<SummaryScope>('all');
  const [summaryStyle, setSummaryStyle] = useState<SummaryStyle>('bullets');
  const [summaryResult, setSummaryResult] = useState('');

  // Q&A state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [questionInput, setQuestionInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Translate state
  const [translateSource, setTranslateSource] = useState<'page' | 'custom'>('page');
  const [customText, setCustomText] = useState('');
  const [targetLang, setTargetLang] = useState('en');
  const [translationResult, setTranslationResult] = useState('');

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, busy]);

  if (!open) return null;

  const callAssistant = async (payload: Record<string, unknown>): Promise<string | null> => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { text?: string; error?: string };
      if (!response.ok || !data.text) {
        setError(data.error || 'Bir hata oluştu. Lütfen tekrar deneyin.');
        return null;
      }
      return data.text;
    } catch {
      setError('Sunucuya bağlanılamadı. Lütfen bağlantınızı kontrol edin.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleSummarize = async () => {
    const sourceText = summaryScope === 'all' ? allText : currentPageText;
    if (!sourceText.trim()) {
      setError('Bu kapsamda özetlenecek metin bulunamadı.');
      return;
    }
    const text = await callAssistant({
      action: 'summarize',
      docTitle,
      documentText: sourceText,
      summaryStyle,
    });
    if (text) setSummaryResult(text);
  };

  const handleAsk = async (preset?: string) => {
    const q = (preset ?? questionInput).trim();
    if (!q || busy) return;
    if (!allText.trim()) {
      setError('Bu belgede soru sorulabilecek metin bulunamadı.');
      return;
    }
    const userMsg: ChatMessage = {
      id: 'u_' + Date.now(),
      role: 'user',
      content: q,
    };
    const nextHistory = messages.concat([userMsg]);
    setMessages(nextHistory);
    setQuestionInput('');

    const reply = await callAssistant({
      action: 'qa',
      docTitle,
      documentText: allText,
      question: q,
      history: messages.map((m) => ({ role: m.role, content: m.content })),
    });
    if (reply) {
      setMessages(
        nextHistory.concat([
          {
            id: 'a_' + Date.now(),
            role: 'assistant',
            content: reply,
          },
        ])
      );
    }
  };

  const handleTranslate = async () => {
    const src = translateSource === 'page' ? currentPageText : customText;
    if (!src.trim()) {
      setError('Çevrilecek bir metin girin veya metin içeren bir sayfa seçin.');
      return;
    }
    const text = await callAssistant({
      action: 'translate',
      docTitle,
      text: src,
      targetLang,
    });
    if (text) setTranslationResult(text);
  };

  const panelBody = (
    <aside
      aria-label="Yapay zeka asistan paneli"
      className="w-[344px] max-w-[92vw] h-full shrink-0 border-l border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171F] flex flex-col z-30"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-zinc-900 dark:text-white leading-tight">
              Belge Asistanı
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              Özet, soru-cevap ve çeviri
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Asistan panelini kapat"
          className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="p-2.5 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
        <div
          role="tablist"
          aria-label="Asistan özellikleri"
          className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/80"
        >
          {(
            [
              { id: 'summarize', label: 'Özetle', icon: FileText },
              { id: 'qa', label: 'Soru Sor', icon: MessageSquare },
              { id: 'translate', label: 'Çevir', icon: Languages },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(item.id);
                  setError(null);
                }}
                className={`h-8 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div
          role="alert"
          className="mx-3 mt-3 p-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-snug">{error}</span>
        </div>
      )}

      {/* TAB 1: SUMMARIZE */}
      {tab === 'summarize' && (
        <div className="flex-1 overflow-y-auto legacy-scroll p-3.5 space-y-4">
          <div className="space-y-3">
            <div>
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block mb-1.5">
                Kapsam
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSummaryScope('all')}
                  className={`h-9 rounded-lg border text-xs font-semibold transition-colors ${
                    summaryScope === 'all'
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  Tüm Belge
                </button>
                <button
                  type="button"
                  onClick={() => setSummaryScope('page')}
                  className={`h-9 rounded-lg border text-xs font-semibold transition-colors ${
                    summaryScope === 'page'
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  Sayfa {currentPageNumber}
                </button>
              </div>
            </div>

            <div>
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block mb-1.5">
                Özet Biçimi
              </span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'short', label: 'Kısa' },
                    { id: 'bullets', label: 'Maddeler' },
                    { id: 'detailed', label: 'Detaylı' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSummaryStyle(s.id)}
                    className={`h-8 rounded-lg border text-xs font-medium transition-colors ${
                      summaryStyle === s.id
                        ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
                        : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleSummarize}
              className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Özetleniyor...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Tek Tıkla Özetle</span>
                </>
              )}
            </button>
          </div>

          {summaryResult ? (
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/80 dark:border-zinc-800">
                {renderCleanTextBlocks(summaryResult)}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onCopyText(summaryResult)}
                  className="h-8 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Kopyala</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddNoteToPage(summaryResult)}
                  className="h-8 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1"
                >
                  <StickyNote className="w-3.5 h-3.5" />
                  <span>Not Ekle</span>
                </button>
              </div>
            </div>
          ) : (
            !busy && (
              <div className="pt-6 text-center px-2">
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Uzun PDF raporlarını saniyeler içinde ana fikirlerine ayırın, sonucu kopyalayın veya doğrudan sayfaya yapışkan not olarak ekleyin.
                </p>
              </div>
            )
          )}
        </div>
      )}

      {/* TAB 2: DOCUMENT Q&A */}
      {tab === 'qa' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto legacy-scroll p-3.5 space-y-3">
            {messages.length === 0 ? (
              <div className="space-y-3 pt-2">
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Belge içeriğiyle ilgili merak ettiğiniz herhangi bir soruyu sorabilirsiniz.
                </p>
                <div className="space-y-1.5">
                  {QUICK_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={busy}
                      onClick={() => handleAsk(q)}
                      className="w-full text-left p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-blue-500 bg-zinc-50/70 dark:bg-zinc-900/40 text-xs font-medium text-zinc-700 dark:text-zinc-200 flex items-center justify-between gap-2 transition-colors"
                    >
                      <span>{q}</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-xl px-3 py-2.5 ${
                      msg.role === 'user'
                        ? 'bg-blue-600 text-white text-xs leading-relaxed'
                        : 'bg-zinc-100 dark:bg-zinc-800/90 border border-zinc-200/70 dark:border-zinc-700'
                    }`}
                  >
                    {msg.role === 'user' ? msg.content : renderCleanTextBlocks(msg.content)}
                  </div>
                  {msg.role === 'assistant' && (
                    <button
                      type="button"
                      onClick={() => onCopyText(msg.content)}
                      className="mt-1 text-[11px] text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Kopyala</span>
                    </button>
                  )}
                </div>
              ))
            )}
            {busy && (
              <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 px-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                <span>Belge inceleniyor...</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk();
            }}
            className="p-3 border-t border-zinc-200 dark:border-zinc-800 shrink-0 space-y-2"
          >
            <div className="flex items-end gap-1.5">
              <textarea
                rows={2}
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleAsk();
                  }
                }}
                placeholder="Belge hakkında soru sorun..."
                aria-label="Belge hakkında soru"
                className="flex-1 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <button
                type="submit"
                disabled={busy || !questionInput.trim()}
                aria-label="Soruyu gönder"
                className="h-10 w-10 shrink-0 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white inline-flex items-center justify-center transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                className="text-[11px] text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Sohbeti temizle</span>
              </button>
            )}
          </form>
        </div>
      )}

      {/* TAB 3: TRANSLATE */}
      {tab === 'translate' && (
        <div className="flex-1 overflow-y-auto legacy-scroll p-3.5 space-y-3.5">
          <div>
            <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block mb-1.5">
              Çevrilecek Kaynak
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setTranslateSource('page')}
                className={`h-9 rounded-lg border text-xs font-semibold ${
                  translateSource === 'page'
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                Sayfa {currentPageNumber}
              </button>
              <button
                type="button"
                onClick={() => setTranslateSource('custom')}
                className={`h-9 rounded-lg border text-xs font-semibold ${
                  translateSource === 'custom'
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                Özel Metin
              </button>
            </div>
          </div>

          {translateSource === 'custom' && (
            <textarea
              rows={4}
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              placeholder="Çevirmek istediğiniz metni buraya yapıştırın..."
              aria-label="Çevrilecek özel metin"
              className="w-full p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
          )}

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              Hedef Dil
            </span>
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium"
            >
              {TARGET_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            disabled={busy}
            onClick={handleTranslate}
            className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Çevriliyor...</span>
              </>
            ) : (
              <>
                <Languages className="w-3.5 h-3.5" />
                <span>Metni Çevir</span>
              </>
            )}
          </button>

          {translationResult && (
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/80 dark:border-zinc-800">
                {renderCleanTextBlocks(translationResult)}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onCopyText(translationResult)}
                  className="h-8 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Kopyala</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddTextBoxToPage(translationResult)}
                  className="h-8 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Sayfaya Ekle</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );

  return (
    <>
      <div className="hidden lg:flex h-full shrink-0">{panelBody}</div>
      <div className="lg:hidden fixed inset-0 z-40 flex justify-end">
        <div
          className="fixed inset-0 bg-black/40"
          onClick={onClose}
          aria-hidden="true"
        />
        <div className="relative h-full z-10">{panelBody}</div>
      </div>
    </>
  );
};
