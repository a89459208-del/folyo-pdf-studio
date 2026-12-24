import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FilePlus,
  FileText,
  Image as ImageIcon,
  Plus,
  Printer,
  RotateCw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  DocumentMeta,
  HeaderFooterConfig,
  HeaderFooterPosition,
  ModalType,
  PageDescriptor,
  PageNumberFormat,
  SavedSignature,
  WatermarkConfig,
} from '../types/pdf';
import type { PdfJsProxy } from '../utils/pdfEngine';
import { renderPageToCanvas } from '../utils/pdfEngine';
import { createId, parsePageRanges, pointsToMm } from '../utils/pdfLogic';

interface DialogFrameProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}

const DialogFrame: React.FC<DialogFrameProps> = ({
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-lg',
  children,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${maxWidth} max-h-[92vh] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#171B24] shadow-2xl flex flex-col overflow-hidden`}
      >
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-3 shrink-0">
          <div>
            <h2 className="font-display text-base font-bold text-zinc-900 dark:text-white">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto legacy-scroll">{children}</div>
      </div>
    </div>
  );
};

/* ---------------- SIGNATURE MODAL ---------------- */
interface SignatureModalProps {
  savedSignatures: SavedSignature[];
  onSaveSignature: (sig: SavedSignature) => void;
  onDeleteSignature: (id: string) => void;
  onInsert: (dataUrl: string, label: string) => void;
  onClose: () => void;
}

const SignatureModal: React.FC<SignatureModalProps> = ({
  savedSignatures,
  onSaveSignature,
  onDeleteSignature,
  onInsert,
  onClose,
}) => {
  const [tab, setTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [inkColor, setInkColor] = useState('#0f172a');
  const [typedName, setTypedName] = useState('');
  const [hasDrawn, setHasDrawn] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastPt = useRef<{ x: number; y: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const getPos = (clientX: number, clientY: number) => {
    const c = canvasRef.current!;
    const rect = c.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * c.width,
      y: ((clientY - rect.top) / rect.height) * c.height,
    };
  };

  const startStroke = (cx: number, cy: number) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getPos(cx, cy);
    lastPt.current = pt;
    setIsDrawing(true);
    setHasDrawn(true);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
    ctx.stroke();
  };

  const moveStroke = (cx: number, cy: number) => {
    if (!isDrawing || !lastPt.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getPos(cx, cy);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPt.current.x, lastPt.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPt.current = pt;
  };

  const endStroke = () => {
    setIsDrawing(false);
    lastPt.current = null;
  };

  const clearCanvas = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx?.clearRect(0, 0, c.width, c.height);
    setHasDrawn(false);
  };

  const handleConfirm = () => {
    if (tab === 'draw') {
      if (!canvasRef.current || !hasDrawn) return;
      const url = canvasRef.current.toDataURL('image/png');
      onSaveSignature({ id: createId('sig'), name: 'Çizim İmzası', dataUrl: url, createdAt: Date.now() });
      onInsert(url, 'Çizim İmzası');
      return;
    }
    if (tab === 'type') {
      const clean = typedName.trim();
      if (!clean) return;
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 180;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = inkColor;
      ctx.font = '700 88px "Caveat", "Brush Script MT", cursive';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(clean, 320, 96);
      const url = c.toDataURL('image/png');
      onSaveSignature({ id: createId('sig'), name: clean, dataUrl: url, createdAt: Date.now() });
      onInsert(url, clean);
    }
  };

  const handleUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onSaveSignature({
          id: createId('sig'),
          name: file.name,
          dataUrl: reader.result,
          createdAt: Date.now(),
        });
        onInsert(reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <DialogFrame
      title="İmza Stüdyosu"
      subtitle="İmzanızı çizin, yazın veya görsel yükleyin. Kayıtlı imzalar cihazınızda saklanır."
      onClose={onClose}
    >
      <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 mb-4">
        {(
          [
            { id: 'draw', label: 'Çiz' },
            { id: 'type', label: 'Yaz' },
            { id: 'upload', label: 'Yükle' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`flex-1 h-9 rounded-md text-xs font-semibold transition-colors ${
              tab === item.id
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab !== 'upload' && (
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">Mürekkep:</span>
            {['#0f172a', '#1d4ed8', '#991b1b'].map((c) => (
              <button
                key={c}
                type="button"
                aria-label={'İmza rengi ' + c}
                onClick={() => setInkColor(c)}
                className={`w-6 h-6 rounded-full border ${
                  inkColor === c ? 'ring-2 ring-blue-500 ring-offset-1' : 'border-zinc-300'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          {tab === 'draw' && (
            <button
              type="button"
              onClick={clearCanvas}
              className="text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
            >
              Temizle
            </button>
          )}
        </div>
      )}

      {tab === 'draw' && (
        <canvas
          ref={canvasRef}
          width={640}
          height={220}
          onMouseDown={(e) => startStroke(e.clientX, e.clientY)}
          onMouseMove={(e) => moveStroke(e.clientX, e.clientY)}
          onMouseUp={endStroke}
          onMouseLeave={endStroke}
          onTouchStart={(e) => {
            const t = e.touches[0];
            if (!t) return;
            e.preventDefault();
            startStroke(t.clientX, t.clientY);
          }}
          onTouchMove={(e) => {
            const t = e.touches[0];
            if (!t) return;
            e.preventDefault();
            moveStroke(t.clientX, t.clientY);
          }}
          onTouchEnd={endStroke}
          className="w-full h-44 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-600 bg-white cursor-crosshair touch-canvas-lock"
        />
      )}

      {tab === 'type' && (
        <div className="space-y-3">
          <input
            type="text"
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            placeholder="Adınız Soyadınız"
            aria-label="İmza metni"
            className="w-full h-10 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm"
          />
          <div className="h-32 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white flex items-center justify-center overflow-hidden px-4">
            <span
              className="font-signature text-5xl"
              style={{ color: inkColor }}
            >
              {typedName.trim() || 'Örnek İmza'}
            </span>
          </div>
        </div>
      )}

      {tab === 'upload' && (
        <div className="p-8 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-600 text-center">
          <Upload className="w-7 h-7 mx-auto mb-2 text-zinc-400" />
          <p className="text-xs text-zinc-600 dark:text-zinc-300 mb-3">
            Şeffaf PNG veya JPG imza görseli seçin
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUpload(f);
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="h-9 px-4 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold"
          >
            Görsel Seç
          </button>
        </div>
      )}

      {tab !== 'upload' && (
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200"
          >
            İptal
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={tab === 'draw' ? !hasDrawn : !typedName.trim()}
            className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-xs font-semibold text-white"
          >
            İmzayı Ekle
          </button>
        </div>
      )}

      {savedSignatures.length > 0 && (
        <div className="mt-5 pt-4 border-t border-zinc-200 dark:border-zinc-800">
          <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
            Kayıtlı İmzalarınız
          </p>
          <div className="grid grid-cols-2 gap-2">
            {savedSignatures.map((sig) => (
              <div
                key={sig.id}
                className="border border-zinc-200 dark:border-zinc-700 rounded-lg p-2 bg-zinc-50 dark:bg-zinc-900/50 flex flex-col gap-1"
              >
                <button
                  type="button"
                  onClick={() => onInsert(sig.dataUrl, sig.name)}
                  className="h-12 w-full bg-white rounded flex items-center justify-center p-1 hover:ring-1 hover:ring-blue-500"
                >
                  <img src={sig.dataUrl} alt={sig.name} className="max-h-10 object-contain" />
                </button>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-zinc-500 truncate">{sig.name}</span>
                  <button
                    type="button"
                    aria-label={'Kayıtlı imzayı sil: ' + sig.name}
                    onClick={() => onDeleteSignature(sig.id)}
                    className="p-1 text-zinc-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </DialogFrame>
  );
};

/* ---------------- ORGANIZE GRID MODAL ---------------- */
interface OrganizeModalProps {
  pages: PageDescriptor[];
  proxies: Record<string, PdfJsProxy>;
  legacyMode: boolean;
  onMovePage: (from: number, to: number) => void;
  onRotatePage: (idx: number) => void;
  onDuplicatePage: (idx: number) => void;
  onDeletePage: (idx: number) => void;
  onAddBlankPage: () => void;
  onMergeFile: () => void;
  onClose: () => void;
}

const OrganizeThumb: React.FC<{ page: PageDescriptor; proxy?: PdfJsProxy; legacyMode: boolean }> = ({
  page,
  proxy,
  legacyMode,
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (legacyMode || page.sourceId === 'blank' || !proxy || !ref.current) return;
    const isRot = page.rotation === 90 || page.rotation === 270;
    const scale = 180 / Math.max(1, isRot ? page.heightPt : page.widthPt);
    renderPageToCanvas(proxy, page.sourcePageIndex, ref.current, scale, page.rotation, 1).catch(
      () => {}
    );
  }, [page, proxy, legacyMode]);

  if (legacyMode || page.sourceId === 'blank') {
    return (
      <div className="w-full aspect-[3/4] rounded border border-zinc-200 dark:border-zinc-700 bg-white flex flex-col items-center justify-center text-xs text-zinc-400">
        <FileText className="w-6 h-6 mb-1" />
        <span>{page.sourceId === 'blank' ? 'Boş Sayfa' : 'Sayfa Önizleme'}</span>
      </div>
    );
  }
  return (
    <div className="w-full aspect-[3/4] bg-zinc-100 dark:bg-zinc-900 rounded border border-zinc-200 dark:border-zinc-700 flex items-center justify-center overflow-hidden p-1">
      <canvas ref={ref} className="max-w-full max-h-full bg-white shadow-xs" />
    </div>
  );
};

const OrganizeModal: React.FC<OrganizeModalProps> = ({
  pages,
  proxies,
  legacyMode,
  onMovePage,
  onRotatePage,
  onDuplicatePage,
  onDeletePage,
  onAddBlankPage,
  onMergeFile,
  onClose,
}) => {
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  return (
    <DialogFrame
      title="Sayfa Düzenleyici"
      subtitle="Sayfaları sürükleyip bırakarak sıralayın, döndürün, çoğaltın veya yeni PDF birleştirin."
      onClose={onClose}
      maxWidth="max-w-4xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-4 border-b border-zinc-200 dark:border-zinc-800">
        <span className="text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
          Toplam {pages.length} sayfa
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onAddBlankPage}
            className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Boş Sayfa Ekle</span>
          </button>
          <button
            type="button"
            onClick={onMergeFile}
            className="h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <FilePlus className="w-3.5 h-3.5" />
            <span>PDF Birleştir</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {pages.map((p, idx) => (
          <div
            key={p.id}
            draggable
            onDragStart={() => setDragIdx(idx)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragIdx !== null && dragIdx !== idx) onMovePage(dragIdx, idx);
              setDragIdx(null);
            }}
            className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-2 bg-zinc-50/70 dark:bg-zinc-900/40 flex flex-col gap-2 cursor-grab active:cursor-grabbing"
          >
            <OrganizeThumb page={p} proxy={proxies[p.sourceId]} legacyMode={legacyMode} />
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono tabular-nums font-bold text-zinc-900 dark:text-white">
                {idx + 1}
              </span>
              <span className="font-mono tabular-nums text-[10px] text-zinc-500">
                {pointsToMm(p.widthPt)}×{pointsToMm(p.heightPt)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                aria-label={'Sayfa ' + (idx + 1) + ' döndür'}
                onClick={() => onRotatePage(idx)}
                className="h-7 w-7 inline-flex items-center justify-center rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label={'Sayfa ' + (idx + 1) + ' çoğalt'}
                onClick={() => onDuplicatePage(idx)}
                className="h-7 w-7 inline-flex items-center justify-center rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label={'Sayfa ' + (idx + 1) + ' sil'}
                disabled={pages.length <= 1}
                onClick={() => onDeletePage(idx)}
                className="h-7 w-7 inline-flex items-center justify-center rounded hover:bg-red-50 dark:hover:bg-red-950/50 text-red-600 disabled:opacity-30"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </DialogFrame>
  );
};

/* ---------------- MAIN MODAL SWITCH ---------------- */
interface StudioModalsProps {
  activeModal: ModalType;
  onClose: () => void;
  pages: PageDescriptor[];
  proxies: Record<string, PdfJsProxy>;
  legacyMode: boolean;
  watermark: WatermarkConfig;
  onChangeWatermark: (patch: Partial<WatermarkConfig>) => void;
  headerFooter: HeaderFooterConfig;
  onChangeHeaderFooter: (patch: Partial<HeaderFooterConfig>) => void;
  meta: DocumentMeta;
  onChangeMeta: (patch: Partial<DocumentMeta>) => void;
  savedSignatures: SavedSignature[];
  onSaveSignature: (sig: SavedSignature) => void;
  onDeleteSignature: (id: string) => void;
  onInsertSignature: (dataUrl: string, label: string) => void;
  onExportPdf: (opts: { flatten: boolean; dpiScale: number; pageIndices?: number[]; filenameSuffix?: string }) => void;
  onExportCurrentPng: () => void;
  onExportText: () => void;
  onPrint: () => void;
  isExporting: boolean;
  onMovePage: (from: number, to: number) => void;
  onRotatePage: (idx: number) => void;
  onDuplicatePage: (idx: number) => void;
  onDeletePage: (idx: number) => void;
  onAddBlankPage: () => void;
  onMergeFile: () => void;
  hasRedactions: boolean;
}

export const StudioModals: React.FC<StudioModalsProps> = ({
  activeModal,
  onClose,
  pages,
  proxies,
  legacyMode,
  watermark,
  onChangeWatermark,
  headerFooter,
  onChangeHeaderFooter,
  meta,
  onChangeMeta,
  savedSignatures,
  onSaveSignature,
  onDeleteSignature,
  onInsertSignature,
  onExportPdf,
  onExportCurrentPng,
  onExportText,
  onPrint,
  isExporting,
  onMovePage,
  onRotatePage,
  onDuplicatePage,
  onDeletePage,
  onAddBlankPage,
  onMergeFile,
  hasRedactions,
}) => {
  const [flatten, setFlatten] = useState(hasRedactions);
  const [dpiScale, setDpiScale] = useState(legacyMode ? 1 : 1.5);
  const [splitInput, setSplitInput] = useState('1-' + Math.min(2, pages.length));

  useEffect(() => {
    setFlatten(hasRedactions);
  }, [hasRedactions, activeModal]);

  useEffect(() => {
    if (legacyMode) setDpiScale(1);
  }, [legacyMode, activeModal]);

  if (!activeModal) return null;

  if (activeModal === 'signature') {
    return (
      <SignatureModal
        savedSignatures={savedSignatures}
        onSaveSignature={onSaveSignature}
        onDeleteSignature={onDeleteSignature}
        onInsert={onInsertSignature}
        onClose={onClose}
      />
    );
  }

  if (activeModal === 'organize') {
    return (
      <OrganizeModal
        pages={pages}
        proxies={proxies}
        legacyMode={legacyMode}
        onMovePage={onMovePage}
        onRotatePage={onRotatePage}
        onDuplicatePage={onDuplicatePage}
        onDeletePage={onDeletePage}
        onAddBlankPage={onAddBlankPage}
        onMergeFile={onMergeFile}
        onClose={onClose}
      />
    );
  }

  if (activeModal === 'watermark') {
    const presets = ['TASLAK', 'GİZLİ', 'ÖRNEK', 'ONAYLANDI', 'KOPYA'];
    return (
      <DialogFrame
        title="Filigran Stüdyosu"
        subtitle="Tüm sayfalara anlık önizlemeli filigran uygulayın ve dışa aktarım sırasında kalıcı olarak işleyin."
        onClose={onClose}
      >
        <div className="space-y-4">
          <label className="flex items-center justify-between p-3 rounded-lg border border-zinc-200 dark:border-zinc-700 cursor-pointer">
            <span className="text-sm font-semibold text-zinc-900 dark:text-white">
              Filigranı Etkinleştir
            </span>
            <input
              type="checkbox"
              checked={watermark.enabled}
              onChange={(e) => onChangeWatermark({ enabled: e.target.checked })}
              className="w-4 h-4 accent-blue-600"
            />
          </label>

          <div>
            <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 block mb-1.5">
              Hızlı Şablonlar
            </span>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onChangeWatermark({ enabled: true, text: p })}
                  className={`h-8 px-3 rounded-lg border text-xs font-semibold ${
                    watermark.text === p && watermark.enabled
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="wm-text" className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 block mb-1">
              Filigran Metni
            </label>
            <input
              id="wm-text"
              type="text"
              value={watermark.text}
              onChange={(e) => onChangeWatermark({ text: e.target.value })}
              placeholder="Örn. TASLAK"
              className="w-full h-10 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
              <div className="flex justify-between">
                <span>Boyut</span>
                <span className="font-mono tabular-nums">{watermark.fontSize}px</span>
              </div>
              <input
                type="range"
                min={24}
                max={110}
                value={watermark.fontSize}
                onChange={(e) => onChangeWatermark({ fontSize: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </label>
            <label className="text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
              <div className="flex justify-between">
                <span>Saydamlık</span>
                <span className="font-mono tabular-nums">{Math.round(watermark.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={55}
                value={Math.round(watermark.opacity * 100)}
                onChange={(e) => onChangeWatermark({ opacity: Number(e.target.value) / 100 })}
                className="w-full accent-blue-600"
              />
            </label>
            <label className="text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
              <div className="flex justify-between">
                <span>Açı</span>
                <span className="font-mono tabular-nums">{watermark.angle}°</span>
              </div>
              <input
                type="range"
                min={-60}
                max={60}
                value={watermark.angle}
                onChange={(e) => onChangeWatermark({ angle: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </label>
            <label className="text-xs text-zinc-600 dark:text-zinc-300 flex items-center justify-between pt-4">
              <span>Döşeme (Çoklu)</span>
              <input
                type="checkbox"
                checked={watermark.tiled}
                onChange={(e) => onChangeWatermark({ tiled: e.target.checked })}
                className="w-4 h-4 accent-blue-600"
              />
            </label>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-600 dark:text-zinc-300">Renk:</span>
            {['#64748b', '#dc2626', '#2563eb', '#0f172a', '#16a34a'].map((c) => (
              <button
                key={c}
                type="button"
                aria-label={'Filigran rengi ' + c}
                onClick={() => onChangeWatermark({ color: c })}
                className={`w-6 h-6 rounded-full border ${
                  watermark.color === c ? 'ring-2 ring-blue-500 ring-offset-1' : 'border-zinc-300'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white"
            >
              Tamam
            </button>
          </div>
        </div>
      </DialogFrame>
    );
  }

  if (activeModal === 'headerFooter') {
    const positions: Array<{ id: HeaderFooterPosition; label: string }> = [
      { id: 'top-left', label: 'Üst Sol' },
      { id: 'top-center', label: 'Üst Orta' },
      { id: 'top-right', label: 'Üst Sağ' },
      { id: 'bottom-left', label: 'Alt Sol' },
      { id: 'bottom-center', label: 'Alt Orta' },
      { id: 'bottom-right', label: 'Alt Sağ' },
    ];
    return (
      <DialogFrame
        title="Sayfa Numarası ve Üst/Alt Bilgi"
        subtitle="Otomatik numaralandırma ve isteğe bağlı başlık/alt bilgi ekleyin."
        onClose={onClose}
      >
        <div className="space-y-4">
          <label className="flex items-center justify-between p-3 rounded-lg border border-zinc-200 dark:border-zinc-700 cursor-pointer">
            <span className="text-sm font-semibold text-zinc-900 dark:text-white">
              Numaralandırmayı Etkinleştir
            </span>
            <input
              type="checkbox"
              checked={headerFooter.enabled}
              onChange={(e) => onChangeHeaderFooter({ enabled: e.target.checked })}
              className="w-4 h-4 accent-blue-600"
            />
          </label>

          <div>
            <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 block mb-1.5">
              Konum
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {positions.map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => onChangeHeaderFooter({ enabled: true, position: pos.id })}
                  className={`h-9 rounded-lg border text-xs font-medium ${
                    headerFooter.position === pos.id
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {pos.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
              <span className="font-semibold">Biçim</span>
              <select
                value={headerFooter.format}
                onChange={(e) => onChangeHeaderFooter({ format: e.target.value as PageNumberFormat })}
                className="w-full h-9 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
              >
                <option value="slash">1 / 4</option>
                <option value="word">Sayfa 1 / 4</option>
                <option value="dash">— 1 —</option>
                <option value="simple">1</option>
              </select>
            </label>
            <label className="text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
              <span className="font-semibold">Yazı Boyutu</span>
              <select
                value={headerFooter.fontSize}
                onChange={(e) => onChangeHeaderFooter({ fontSize: Number(e.target.value) })}
                className="w-full h-9 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
              >
                {[9, 10, 11, 12, 14].map((s) => (
                  <option key={s} value={s}>
                    {s}pt
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div>
            <label htmlFor="hf-prefix" className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 block mb-1">
              Ön Ek / Başlık Metni (Opsiyonel)
            </label>
            <input
              id="hf-prefix"
              type="text"
              value={headerFooter.prefixText}
              onChange={(e) => onChangeHeaderFooter({ prefixText: e.target.value })}
              placeholder="Örn. Folyo Raporu 2026"
              className="w-full h-10 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white"
            >
              Tamam
            </button>
          </div>
        </div>
      </DialogFrame>
    );
  }

  if (activeModal === 'export') {
    return (
      <DialogFrame
        title="Dışa Aktar ve Yazdır"
        subtitle="Değişikliklerinizi, imzalarınızı ve filigranlarınızı kalıcı olarak PDF veya görsel olarak kaydedin."
        onClose={onClose}
      >
        <div className="space-y-4">
          <label className="flex items-start gap-3 p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-700 cursor-pointer bg-zinc-50/70 dark:bg-zinc-900/40">
            <input
              type="checkbox"
              checked={flatten}
              onChange={(e) => setFlatten(e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-blue-600 shrink-0"
            />
            <div>
              <span className="text-sm font-semibold text-zinc-900 dark:text-white inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                Düzleştirilmiş PDF (Güvenli Sansür & Uyumluluk)
              </span>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                Sayfaları görsele dönüştürür; sansürlediğiniz alanların altındaki metinler tamamen silinir ve eski Android cihazlarda hızlı açılır.
              </p>
            </div>
          </label>

          <div>
            <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 block mb-1.5">
              Çözünürlük ve Bellek Profili
            </span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { scale: 1, title: 'Hafif (1.0x)', desc: 'Android 4.4.4 / Küçük dosya' },
                { scale: 1.5, title: 'Dengeli (1.5x)', desc: 'Önerilen kalite' },
                { scale: 2, title: 'Yüksek (2.0x)', desc: 'Baskı kalitesi' },
              ].map((opt) => (
                <button
                  key={opt.scale}
                  type="button"
                  onClick={() => setDpiScale(opt.scale)}
                  className={`p-2.5 rounded-lg border text-left transition-colors ${
                    dpiScale === opt.scale
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50'
                      : 'border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  <div className="text-xs font-bold text-zinc-900 dark:text-white">{opt.title}</div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => onExportPdf({ flatten, dpiScale })}
            className="w-full h-11 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>{isExporting ? 'PDF Hazırlanıyor...' : 'PDF Olarak İndir'}</span>
          </button>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={onExportCurrentPng}
              className="h-10 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1.5"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Sayfa PNG</span>
            </button>
            <button
              type="button"
              onClick={onExportText}
              className="h-10 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Metin TXT</span>
            </button>
            <button
              type="button"
              onClick={onPrint}
              className="h-10 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Yazdır</span>
            </button>
          </div>

          <div className="pt-2 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>Eski cihaz veya tablet mi kullanıyorsunuz?</span>
            <a
              href="/kitkat-tablet.html"
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              Android 4.4.4 Tablet Sürümü
            </a>
          </div>
        </div>
      </DialogFrame>
    );
  }

  if (activeModal === 'split') {
    const parsed = parsePageRanges(splitInput, pages.length);
    return (
      <DialogFrame
        title="Sayfa Böl / Çıkar"
        subtitle={'Toplam ' + pages.length + ' sayfadan istediğiniz aralığı ayrı bir PDF olarak indirin.'}
        onClose={onClose}
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="split-range" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
              Sayfa Aralığı (ör. 1-2, 4)
            </label>
            <input
              id="split-range"
              type="text"
              value={splitInput}
              onChange={(e) => setSplitInput(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono text-sm"
            />
            {parsed.error ? (
              <p className="text-xs text-red-600 dark:text-red-400 mt-1.5">{parsed.error}</p>
            ) : (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 font-mono tabular-nums">
                Seçilen sayfalar: {parsed.indices.map((i) => i + 1).join(', ')} ({parsed.indices.length} sayfa)
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200"
            >
              İptal
            </button>
            <button
              type="button"
              disabled={!!parsed.error || isExporting}
              onClick={() =>
                onExportPdf({
                  flatten: false,
                  dpiScale: legacyMode ? 1 : 1.5,
                  pageIndices: parsed.indices,
                  filenameSuffix: '_secili',
                })
              }
              className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-xs font-semibold text-white"
            >
              Seçilenleri İndir
            </button>
          </div>
        </div>
      </DialogFrame>
    );
  }

  if (activeModal === 'metadata') {
    return (
      <DialogFrame
        title="Belge Meta Verileri"
        subtitle="Bu bilgiler dışa aktarılan PDF dosyasının özellikler bölümüne yazılır."
        onClose={onClose}
      >
        <div className="space-y-3">
          {(
            [
              { key: 'title', label: 'Başlık' },
              { key: 'author', label: 'Yazar' },
              { key: 'subject', label: 'Konu' },
              { key: 'keywords', label: 'Anahtar Kelimeler (virgülle)' },
            ] as const
          ).map((field) => (
            <label key={field.key} className="block space-y-1">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                {field.label}
              </span>
              <input
                type="text"
                value={meta[field.key]}
                onChange={(e) => onChangeMeta({ [field.key]: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm"
              />
            </label>
          ))}
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white"
            >
              Kaydet
            </button>
          </div>
        </div>
      </DialogFrame>
    );
  }

  if (activeModal === 'shortcuts') {
    const list = [
      ['V', 'Seç / Taşı'],
      ['H', 'El ile Kaydır'],
      ['T', 'Metin Ekle'],
      ['M', 'Vurgulayıcı'],
      ['P', 'Serbest Çizim'],
      ['R', 'Şekil Çiz'],
      ['N', 'Yapışkan Not'],
      ['D', 'Damga Ekle'],
      ['S', 'İmza Stüdyosu'],
      ['X', 'Sansürle'],
      ['Ctrl + Z', 'Geri Al'],
      ['Ctrl + Y', 'İleri Al'],
      ['Ctrl + F', 'Belge İçinde Ara'],
      ['← / →', 'Önceki / Sonraki Sayfa'],
      ['+ / -', 'Yakınlaştır / Uzaklaştır'],
      ['Delete', 'Seçili Öğeyi Sil'],
    ];
    return (
      <DialogFrame title="Klavye Kısayolları" onClose={onClose}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
          {list.map(([k, desc]) => (
            <div
              key={k}
              className="flex items-center justify-between py-1.5 border-b border-zinc-100 dark:border-zinc-800"
            >
              <span className="text-zinc-600 dark:text-zinc-300">{desc}</span>
              <kbd className="font-mono px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-semibold">
                {k}
              </kbd>
            </div>
          ))}
        </div>
      </DialogFrame>
    );
  }

  return null;
};
