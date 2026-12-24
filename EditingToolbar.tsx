import React from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BadgeCheck,
  Bold,
  Copy,
  Eraser,
  EyeOff,
  FileMinus2,
  FilePlus2,
  Hand,
  Hash,
  Highlighter,
  ImagePlus,
  Italic,
  MousePointer2,
  PenTool,
  PlusSquare,
  RotateCw,
  Scissors,
  Shapes,
  Signature,
  Square,
  Stamp,
  StickyNote,
  Trash2,
  Type,
} from 'lucide-react';
import type {
  Annotation,
  ModalType,
  ShapeKind,
  StampPreset,
  ToolStyleSettings,
  ToolType,
} from '../types/pdf';

const INK_COLORS = ['#09090b', '#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#ffffff'];
const HIGHLIGHT_COLORS = ['#fde047', '#86efac', '#7dd3fc', '#f9a8d4', '#fdba74'];
const STAMP_PRESETS: StampPreset[] = [
  'ONAYLANDI',
  'İNCELENDİ',
  'GİZLİ',
  'TASLAK',
  'ACİL',
  'KOPYA',
];
const SHAPE_OPTIONS: Array<{ id: ShapeKind; label: string }> = [
  { id: 'rect', label: 'Kare' },
  { id: 'circle', label: 'Daire' },
  { id: 'line', label: 'Çizgi' },
  { id: 'arrow', label: 'Ok' },
  { id: 'check', label: 'Tik' },
  { id: 'cross', label: 'Çarpı' },
];

interface EditingToolbarProps {
  activeTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
  selectedAnnotation: Annotation | null;
  styleSettings: ToolStyleSettings;
  onChangeStyle: (patch: Partial<ToolStyleSettings>) => void;
  onUpdateSelected: (patch: Partial<Annotation>) => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  onAddBlankPage: () => void;
  onMergeFile: () => void;
  onDeleteCurrentPage: () => void;
  onRotateCurrentPage: () => void;
  canDeletePage: boolean;
  onClearPageAnnotations: () => void;
  currentPageAnnCount: number;
  onOpenModal: (modal: ModalType) => void;
  watermarkEnabled: boolean;
  headerFooterEnabled: boolean;
}

interface RibbonBtnProps {
  icon: React.FC<{ className?: string }>;
  label: string;
  active?: boolean;
  accent?: 'blue' | 'danger' | 'neutral';
  disabled?: boolean;
  title?: string;
  onClick: () => void;
}

const RibbonButton: React.FC<RibbonBtnProps> = ({
  icon: Icon,
  label,
  active,
  accent = 'neutral',
  disabled,
  title,
  onClick,
}) => {
  const stateClasses = active
    ? 'bg-blue-600 text-white shadow-xs'
    : accent === 'danger'
      ? 'text-zinc-600 dark:text-zinc-300 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300'
      : accent === 'blue'
        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-white';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title || label}
      aria-label={label}
      aria-pressed={active}
      className={`min-w-[54px] sm:min-w-[58px] h-12 sm:h-[50px] px-2 rounded-lg flex flex-col items-center justify-center gap-1 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-35 disabled:pointer-events-none ${stateClasses}`}
    >
      <Icon className="w-[17px] h-[17px] shrink-0" />
      <span className="text-[10.5px] font-semibold leading-none whitespace-nowrap">{label}</span>
    </button>
  );
};

export const EditingToolbar: React.FC<EditingToolbarProps> = ({
  activeTool,
  onSelectTool,
  selectedAnnotation,
  styleSettings,
  onChangeStyle,
  onUpdateSelected,
  onDeleteSelected,
  onDuplicateSelected,
  onAddBlankPage,
  onMergeFile,
  onDeleteCurrentPage,
  onRotateCurrentPage,
  canDeletePage,
  onClearPageAnnotations,
  currentPageAnnCount,
  onOpenModal,
  watermarkEnabled,
  headerFooterEnabled,
}) => {
  const showHighlightColors =
    activeTool === 'highlight' || selectedAnnotation?.type === 'highlight';
  const showInkColors =
    activeTool === 'draw' ||
    activeTool === 'shape' ||
    activeTool === 'text' ||
    activeTool === 'note' ||
    activeTool === 'stamp' ||
    (selectedAnnotation &&
      selectedAnnotation.type !== 'highlight' &&
      selectedAnnotation.type !== 'redact' &&
      selectedAnnotation.type !== 'image' &&
      selectedAnnotation.type !== 'signature');

  const showSubBar =
    showHighlightColors ||
    showInkColors ||
    selectedAnnotation !== null ||
    activeTool === 'redact';

  const activeColor = selectedAnnotation
    ? selectedAnnotation.color
    : showHighlightColors
      ? styleSettings.highlightColor
      : styleSettings.color;

  const setColor = (hex: string) => {
    if (showHighlightColors) {
      onChangeStyle({ highlightColor: hex });
      if (selectedAnnotation?.type === 'highlight') onUpdateSelected({ color: hex });
    } else {
      onChangeStyle({ color: hex });
      if (selectedAnnotation) onUpdateSelected({ color: hex });
    }
  };

  return (
    <div
      role="toolbar"
      aria-label="PDF düzenleme araç çubuğu"
      className="shrink-0 bg-white dark:bg-[#14171F] border-b border-zinc-200 dark:border-zinc-800 z-20"
    >
      {/* Primary Grouped Ribbon */}
      <div className="px-2 sm:px-3 py-1.5 overflow-x-auto legacy-scroll">
        <div className="flex items-center gap-1 min-w-max">
          {/* Group 1: Selection & Pan */}
          <div className="flex items-center gap-0.5 pr-2 mr-1 border-r border-zinc-200 dark:border-zinc-800">
            <RibbonButton
              icon={MousePointer2}
              label="Seç"
              title="Seç ve Taşı (V)"
              active={activeTool === 'select'}
              onClick={() => onSelectTool('select')}
            />
            <RibbonButton
              icon={Hand}
              label="Kaydır"
              title="El ile Kaydır (H)"
              active={activeTool === 'pan'}
              onClick={() => onSelectTool('pan')}
            />
          </div>

          {/* Group 2: Annotate & Draw */}
          <div className="flex items-center gap-0.5 pr-2 mr-1 border-r border-zinc-200 dark:border-zinc-800">
            <RibbonButton
              icon={Type}
              label="Metin"
              title="Metin Ekle (T)"
              active={activeTool === 'text'}
              onClick={() => onSelectTool('text')}
            />
            <RibbonButton
              icon={Highlighter}
              label="Vurgula"
              title="Metin Vurgula (M)"
              active={activeTool === 'highlight'}
              onClick={() => onSelectTool('highlight')}
            />
            <RibbonButton
              icon={PenTool}
              label="Çizim"
              title="Serbest Çizim (P)"
              active={activeTool === 'draw'}
              onClick={() => onSelectTool('draw')}
            />
            <RibbonButton
              icon={Shapes}
              label="Şekil"
              title="Şekil Çiz (R)"
              active={activeTool === 'shape'}
              onClick={() => onSelectTool('shape')}
            />
            <RibbonButton
              icon={StickyNote}
              label="Not"
              title="Yapışkan Not Ekle (N)"
              active={activeTool === 'note'}
              onClick={() => onSelectTool('note')}
            />
          </div>

          {/* Group 3: Sign, Stamp, Image, Redact */}
          <div className="flex items-center gap-0.5 pr-2 mr-1 border-r border-zinc-200 dark:border-zinc-800">
            <RibbonButton
              icon={Signature}
              label="İmza"
              title="İmza Ekle (S)"
              active={activeTool === 'signature'}
              onClick={() => onSelectTool('signature')}
            />
            <RibbonButton
              icon={BadgeCheck}
              label="Damga"
              title="Hazır Damga Ekle (D)"
              active={activeTool === 'stamp'}
              onClick={() => onSelectTool('stamp')}
            />
            <RibbonButton
              icon={ImagePlus}
              label="Görsel"
              title="Görsel Ekle (I)"
              active={activeTool === 'image'}
              onClick={() => onSelectTool('image')}
            />
            <RibbonButton
              icon={EyeOff}
              label="Sansürle"
              title="Hassas Alanı Sansürle (X)"
              active={activeTool === 'redact'}
              onClick={() => onSelectTool('redact')}
            />
          </div>

          {/* Group 4: Page Operations (Merge / Add / Split / Rotate / Delete) */}
          <div className="flex items-center gap-0.5 pr-2 mr-1 border-r border-zinc-200 dark:border-zinc-800">
            <RibbonButton
              icon={PlusSquare}
              label="Sayfa +"
              title="Yeni Boş Sayfa Ekle"
              onClick={onAddBlankPage}
            />
            <RibbonButton
              icon={FilePlus2}
              label="Birleştir"
              title="Başka PDF Dosyası Birleştir"
              onClick={onMergeFile}
            />
            <RibbonButton
              icon={Scissors}
              label="Böl"
              title="Sayfa Aralığı Çıkar / Böl"
              onClick={() => onOpenModal('split')}
            />
            <RibbonButton
              icon={RotateCw}
              label="Döndür"
              title="Aktif Sayfayı 90° Sağa Döndür"
              onClick={onRotateCurrentPage}
            />
            <RibbonButton
              icon={FileMinus2}
              label="Sayfa Sil"
              title="Aktif Sayfayı Sil"
              accent="danger"
              disabled={!canDeletePage}
              onClick={onDeleteCurrentPage}
            />
          </div>

          {/* Group 5: Studio Enhancements */}
          <div className="flex items-center gap-0.5">
            <RibbonButton
              icon={Stamp}
              label="Filigran"
              title="Filigran Stüdyosu"
              accent={watermarkEnabled ? 'blue' : 'neutral'}
              onClick={() => onOpenModal('watermark')}
            />
            <RibbonButton
              icon={Hash}
              label="Numara"
              title="Sayfa Numarası ve Üst/Alt Bilgi"
              accent={headerFooterEnabled ? 'blue' : 'neutral'}
              onClick={() => onOpenModal('headerFooter')}
            />
            <RibbonButton
              icon={Eraser}
              label="Temizle"
              title="Bu Sayfadaki Tüm Eklemeleri Temizle"
              accent="danger"
              disabled={currentPageAnnCount === 0}
              onClick={onClearPageAnnotations}
            />
          </div>
        </div>
      </div>

      {/* Contextual Style & Properties Strip (only visible when a drawing tool or item is active) */}
      {showSubBar && (
        <div className="px-3 py-1.5 bg-zinc-50 dark:bg-[#191D27] border-t border-zinc-200/80 dark:border-zinc-800 flex items-center gap-3 overflow-x-auto legacy-scroll text-xs">
          {(showHighlightColors || showInkColors) && (
            <div className="flex items-center gap-1.5 shrink-0" role="group" aria-label="Renk paleti">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Renk
              </span>
              {(showHighlightColors ? HIGHLIGHT_COLORS : INK_COLORS).map((hex) => {
                const isSelected = activeColor.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColor(hex)}
                    aria-label={'Renk ' + hex}
                    className={`w-6 h-6 rounded-full border shrink-0 transition-transform ${
                      isSelected
                        ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-zinc-900 scale-105 border-zinc-400'
                        : 'border-zinc-300 dark:border-zinc-600'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                );
              })}
            </div>
          )}

          {(activeTool === 'draw' ||
            activeTool === 'highlight' ||
            activeTool === 'shape' ||
            selectedAnnotation?.type === 'draw' ||
            selectedAnnotation?.type === 'highlight' ||
            selectedAnnotation?.type === 'shape') && (
            <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300 whitespace-nowrap shrink-0">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Kalınlık
              </span>
              <select
                aria-label="Çizgi kalınlığı"
                value={
                  selectedAnnotation &&
                  (selectedAnnotation.type === 'draw' ||
                    selectedAnnotation.type === 'highlight' ||
                    selectedAnnotation.type === 'shape')
                    ? selectedAnnotation.strokeWidth
                    : activeTool === 'highlight'
                      ? styleSettings.highlightWidth
                      : styleSettings.strokeWidth
                }
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (activeTool === 'highlight' || selectedAnnotation?.type === 'highlight') {
                    onChangeStyle({ highlightWidth: v });
                  } else {
                    onChangeStyle({ strokeWidth: v });
                  }
                  if (
                    selectedAnnotation &&
                    (selectedAnnotation.type === 'draw' ||
                      selectedAnnotation.type === 'highlight' ||
                      selectedAnnotation.type === 'shape')
                  ) {
                    onUpdateSelected({ strokeWidth: v } as Partial<Annotation>);
                  }
                }}
                className="h-7 px-2 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
              >
                {activeTool === 'highlight' || selectedAnnotation?.type === 'highlight' ? (
                  <>
                    <option value={12}>İnce (12px)</option>
                    <option value={18}>Orta (18px)</option>
                    <option value={26}>Kalın (26px)</option>
                  </>
                ) : (
                  <>
                    <option value={1.5}>İnce (1.5px)</option>
                    <option value={3}>Orta (3px)</option>
                    <option value={5}>Kalın (5px)</option>
                    <option value={8}>Çok Kalın (8px)</option>
                  </>
                )}
              </select>
            </label>
          )}

          {(activeTool === 'shape' || selectedAnnotation?.type === 'shape') && (
            <div className="flex items-center gap-1 shrink-0">
              {SHAPE_OPTIONS.map((opt) => {
                const active =
                  (selectedAnnotation?.type === 'shape'
                    ? selectedAnnotation.shapeKind
                    : styleSettings.shapeKind) === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onChangeStyle({ shapeKind: opt.id });
                      if (selectedAnnotation?.type === 'shape') {
                        onUpdateSelected({ shapeKind: opt.id } as Partial<Annotation>);
                      }
                    }}
                    className={`h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                        : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/80 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {activeTool === 'stamp' && (
            <div className="flex items-center gap-1 shrink-0">
              {STAMP_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangeStyle({ stampPreset: preset })}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-bold whitespace-nowrap transition-colors ${
                    styleSettings.stampPreset === preset
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                      : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/80 dark:hover:bg-zinc-800'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          )}

          {(activeTool === 'text' || selectedAnnotation?.type === 'text') && (
            <div className="flex items-center gap-1 shrink-0">
              <select
                aria-label="Yazı boyutu"
                value={
                  selectedAnnotation?.type === 'text'
                    ? selectedAnnotation.fontSize
                    : styleSettings.fontSize
                }
                onChange={(e) => {
                  const fs = Number(e.target.value);
                  onChangeStyle({ fontSize: fs });
                  if (selectedAnnotation?.type === 'text') {
                    onUpdateSelected({ fontSize: fs } as Partial<Annotation>);
                  }
                }}
                className="h-7 px-2 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
              >
                {[10, 12, 14, 16, 18, 22, 26, 32, 40].map((s) => (
                  <option key={s} value={s}>
                    {s}pt
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="Kalın"
                onClick={() => {
                  const next =
                    selectedAnnotation?.type === 'text'
                      ? !selectedAnnotation.bold
                      : !styleSettings.bold;
                  onChangeStyle({ bold: next });
                  if (selectedAnnotation?.type === 'text') {
                    onUpdateSelected({ bold: next } as Partial<Annotation>);
                  }
                }}
                className={`h-7 w-7 rounded inline-flex items-center justify-center ${
                  (selectedAnnotation?.type === 'text'
                    ? selectedAnnotation.bold
                    : styleSettings.bold)
                    ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-200'
                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                }`}
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="İtalik"
                onClick={() => {
                  const next =
                    selectedAnnotation?.type === 'text'
                      ? !selectedAnnotation.italic
                      : !styleSettings.italic;
                  onChangeStyle({ italic: next });
                  if (selectedAnnotation?.type === 'text') {
                    onUpdateSelected({ italic: next } as Partial<Annotation>);
                  }
                }}
                className={`h-7 w-7 rounded inline-flex items-center justify-center ${
                  (selectedAnnotation?.type === 'text'
                    ? selectedAnnotation.italic
                    : styleSettings.italic)
                    ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-200'
                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                }`}
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
              <div className="flex items-center border-l border-zinc-200 dark:border-zinc-700 pl-1 gap-0.5">
                {(['left', 'center', 'right'] as const).map((al) => {
                  const Icon =
                    al === 'left' ? AlignLeft : al === 'center' ? AlignCenter : AlignRight;
                  const currentAlign =
                    selectedAnnotation?.type === 'text'
                      ? selectedAnnotation.align
                      : styleSettings.textAlign;
                  return (
                    <button
                      key={al}
                      type="button"
                      aria-label={'Hizala ' + al}
                      onClick={() => {
                        onChangeStyle({ textAlign: al });
                        if (selectedAnnotation?.type === 'text') {
                          onUpdateSelected({ align: al } as Partial<Annotation>);
                        }
                      }}
                      className={`h-7 w-7 rounded inline-flex items-center justify-center ${
                        currentAlign === al
                          ? 'bg-zinc-200 dark:bg-zinc-700 text-zinc-900 dark:text-white'
                          : 'text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                aria-label="Arka plan kutusu"
                title="Beyaz arka plan kutusu"
                onClick={() => {
                  const current =
                    selectedAnnotation?.type === 'text'
                      ? selectedAnnotation.bgColor
                      : styleSettings.textBgColor;
                  const next = current === 'transparent' ? '#ffffff' : 'transparent';
                  onChangeStyle({ textBgColor: next });
                  if (selectedAnnotation?.type === 'text') {
                    onUpdateSelected({ bgColor: next } as Partial<Annotation>);
                  }
                }}
                className={`h-7 px-2 rounded text-xs inline-flex items-center gap-1 whitespace-nowrap ${
                  (selectedAnnotation?.type === 'text'
                    ? selectedAnnotation.bgColor
                    : styleSettings.textBgColor) !== 'transparent'
                    ? 'bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900'
                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                }`}
              >
                <Square className="w-3 h-3" />
                <span>Dolgu</span>
              </button>
            </div>
          )}

          {activeTool === 'redact' && !selectedAnnotation && (
            <p className="text-xs text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
              Sansürlemek istediğiniz bölgenin üzerinden sürükleyin. Kalıcı silme için dışa aktarırken Düzleştirilmiş PDF seçin.
            </p>
          )}

          {selectedAnnotation && (
            <div className="flex items-center gap-1.5 ml-auto pl-2 border-l border-zinc-200 dark:border-zinc-700 shrink-0">
              <button
                type="button"
                onClick={onDuplicateSelected}
                aria-label="Seçili öğeyi çoğalt"
                className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Çoğalt</span>
              </button>
              <button
                type="button"
                onClick={onDeleteSelected}
                aria-label="Seçili öğeyi sil"
                className="h-7 px-2.5 rounded-md bg-red-50 dark:bg-red-950/50 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/60 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Sil</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
