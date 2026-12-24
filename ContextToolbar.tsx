import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eye,
  FileText,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  ScrollText,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ReadingFilter, ViewMode } from '../types/pdf';

interface ContextToolbarProps {
  currentPage: number; // 0-based
  totalPages: number;
  onGoToPage: (idx: number) => void;
  zoom: number;
  onSetZoom: (z: number) => void;
  onFitWidth: () => void;
  onRotatePage: (dir: 'left' | 'right') => void;
  viewMode: ViewMode;
  onSetViewMode: (mode: ViewMode) => void;
  readingFilter: ReadingFilter;
  onSetReadingFilter: (filter: ReadingFilter) => void;
  isSpeaking: boolean;
  onToggleSpeak: () => void;
  onTogglePresentation: () => void;
  legacyMode: boolean;
}

export const ContextToolbar: React.FC<ContextToolbarProps> = ({
  currentPage,
  totalPages,
  onGoToPage,
  zoom,
  onSetZoom,
  onFitWidth,
  onRotatePage,
  viewMode,
  onSetViewMode,
  readingFilter,
  onSetReadingFilter,
  isSpeaking,
  onToggleSpeak,
  onTogglePresentation,
  legacyMode,
}) => {
  return (
    <div className="shrink-0 h-11 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171F] px-2 sm:px-3 flex items-center justify-between gap-2 overflow-x-auto legacy-scroll z-20">
      {/* Left: Page Navigation + Zoom */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <div className="flex items-center border border-zinc-200 dark:border-zinc-700 rounded-lg bg-zinc-50 dark:bg-zinc-900 overflow-hidden">
          <button
            type="button"
            onClick={() => onGoToPage(Math.max(0, currentPage - 1))}
            disabled={currentPage <= 0}
            aria-label="Önceki sayfa"
            className="h-7 w-7 inline-flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 disabled:opacity-30"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="px-2 text-xs font-mono tabular-nums text-zinc-800 dark:text-zinc-200 whitespace-nowrap select-none">
            {totalPages > 0 ? currentPage + 1 : 0} / {totalPages}
          </span>
          <button
            type="button"
            onClick={() => onGoToPage(Math.min(totalPages - 1, currentPage + 1))}
            disabled={currentPage >= totalPages - 1}
            aria-label="Sonraki sayfa"
            className="h-7 w-7 inline-flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 disabled:opacity-30"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center border border-zinc-200 dark:border-zinc-700 rounded-lg bg-zinc-50 dark:bg-zinc-900 overflow-hidden">
          <button
            type="button"
            onClick={() => onSetZoom(Math.max(0.4, Math.round((zoom - 0.15) * 100) / 100))}
            aria-label="Uzaklaştır"
            className="h-7 w-7 inline-flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onFitWidth}
            title="Genişliğe sığdır"
            className="px-2 h-7 text-xs font-mono tabular-nums text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 whitespace-nowrap"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => onSetZoom(Math.min(2.5, Math.round((zoom + 0.15) * 100) / 100))}
            aria-label="Yakınlaştır"
            className="h-7 w-7 inline-flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-0.5 pl-1 border-l border-zinc-200 dark:border-zinc-700">
          <button
            type="button"
            onClick={() => onRotatePage('left')}
            aria-label="Sayfayı sola döndür"
            title="90° Sola Döndür"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onRotatePage('right')}
            aria-label="Sayfayı sağa döndür"
            title="90° Sağa Döndür"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right: View Modes, Paper Filter, Read Aloud, Presentation */}
      <div className="flex items-center gap-1.5 shrink-0">
        {!legacyMode && (
          <div
            role="group"
            aria-label="Görünüm modu"
            className="hidden md:flex items-center p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-800"
          >
            {(
              [
                { id: 'single', label: 'Tek', icon: FileText },
                { id: 'continuous', label: 'Sürekli', icon: ScrollText },
                { id: 'spread', label: 'Yan Yana', icon: Columns2 },
              ] as const
            ).map((mode) => {
              const Icon = mode.icon;
              const active = viewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onSetViewMode(mode.id)}
                  aria-label={mode.label + ' sayfa görünümü'}
                  title={mode.label}
                  className={`h-6 px-2 rounded text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span className="hidden lg:inline">{mode.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <label className="inline-flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-300">
          <Eye className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
          <select
            aria-label="Kağıt okuma filtresi"
            value={readingFilter}
            onChange={(e) => onSetReadingFilter(e.target.value as ReadingFilter)}
            className="h-7 px-2 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200"
          >
            <option value="none">Standart</option>
            <option value="sepia">Sepya</option>
            <option value="night">Gece</option>
            <option value="contrast">Yüksek Kontrast</option>
          </select>
        </label>

        <button
          type="button"
          onClick={onToggleSpeak}
          aria-label={isSpeaking ? 'Sesli okumayı durdur' : 'Sayfayı sesli oku'}
          aria-pressed={isSpeaking}
          title={isSpeaking ? 'Sesli Okumayı Durdur' : 'Sesli Oku'}
          className={`h-7 px-2 inline-flex items-center gap-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
            isSpeaking
              ? 'bg-blue-600 text-white'
              : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">{isSpeaking ? 'Durdur' : 'Sesli Oku'}</span>
        </button>

        <button
          type="button"
          onClick={onTogglePresentation}
          aria-label="Sunum modu"
          title="Tam Ekran Sunum Modu"
          className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
