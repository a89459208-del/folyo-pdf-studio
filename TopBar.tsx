import React, { useState, useRef, useEffect } from 'react';
import {
  Download,
  FolderOpen,
  LayoutGrid,
  Moon,
  PanelLeft,
  Redo2,
  Search,
  Sparkles,
  Sun,
  Undo2,
  Zap,
  Keyboard,
} from 'lucide-react';
import type { ModalType } from '../types/pdf';

interface TopBarProps {
  docName: string;
  onRenameDoc: (next: string) => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenFile: () => void;
  onOpenModal: (modal: ModalType) => void;
  onOpenSearch: () => void;
  darkMode: boolean;
  onToggleDark: () => void;
  legacyMode: boolean;
  onToggleLegacyMode: () => void;
  assistantOpen: boolean;
  onToggleAssistant: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  docName,
  onRenameDoc,
  sidebarOpen,
  onToggleSidebar,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenFile,
  onOpenModal,
  onOpenSearch,
  darkMode,
  onToggleDark,
  legacyMode,
  onToggleLegacyMode,
  assistantOpen,
  onToggleAssistant,
}) => {
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(docName);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftTitle(docName);
  }, [docName]);

  useEffect(() => {
    if (editingTitle && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingTitle]);

  const commitTitle = () => {
    const cleaned = draftTitle.trim();
    if (cleaned) {
      onRenameDoc(cleaned.toLowerCase().endsWith('.pdf') ? cleaned : cleaned + '.pdf');
    } else {
      setDraftTitle(docName);
    }
    setEditingTitle(false);
  };

  return (
    <header className="h-14 shrink-0 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171F] px-2 sm:px-4 flex items-center justify-between gap-2 sm:gap-4 z-30">
      {/* Zone 1: Brand + Sidebar Toggle + Document Title */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? 'Kenar çubuğunu gizle' : 'Kenar çubuğunu göster'}
          aria-expanded={sidebarOpen}
          className="h-10 w-10 sm:h-9 sm:w-9 shrink-0 inline-flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-colors"
        >
          <PanelLeft className="w-[18px] h-[18px]" />
        </button>

        <span className="font-display text-lg font-extrabold tracking-tight text-zinc-900 dark:text-white whitespace-nowrap shrink-0 select-none">
          Folyo
        </span>

        <span
          className="hidden sm:inline text-zinc-300 dark:text-zinc-700 select-none shrink-0"
          aria-hidden="true"
        >
          /
        </span>

        {editingTitle ? (
          <input
            ref={inputRef}
            type="text"
            value={draftTitle}
            aria-label="Belge adını düzenle"
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTitle();
              if (e.key === 'Escape') {
                setDraftTitle(docName);
                setEditingTitle(false);
              }
            }}
            className="hidden sm:block text-sm font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 px-2 py-1 rounded-md border border-blue-500 focus:outline-none max-w-[200px] md:max-w-[260px]"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditingTitle(true)}
            title="Belge adını değiştirmek için tıklayın"
            className="hidden sm:block text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white truncate max-w-[140px] md:max-w-[240px] px-1.5 py-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors text-left"
          >
            {docName}
          </button>
        )}
      </div>

      {/* Zone 2: History & Full-Grid View */}
      <div className="hidden md:flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Geri Al"
          title="Geri Al (Ctrl+Z)"
          className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:pointer-events-none whitespace-nowrap transition-colors"
        >
          <Undo2 className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Geri Al</span>
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="İleri Al"
          title="İleri Al (Ctrl+Y)"
          className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:pointer-events-none whitespace-nowrap transition-colors"
        >
          <Redo2 className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">İleri Al</span>
        </button>
        <span className="w-px h-5 bg-zinc-200 dark:bg-zinc-800 mx-1" aria-hidden="true" />
        <button
          type="button"
          onClick={() => onOpenModal('organize')}
          className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 transition-colors"
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          <span>Sayfa Düzeni</span>
        </button>
      </div>

      {/* Zone 3: Controls + Primary Export Action */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleAssistant}
          aria-label={assistantOpen ? 'Asistan panelini gizle' : 'Belge asistanını aç'}
          aria-pressed={assistantOpen}
          className={`h-10 sm:h-9 px-2.5 sm:px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            assistantOpen
              ? 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
              : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Asistan</span>
        </button>

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Belge içinde ara"
          title="Ara (Ctrl+F)"
          className="h-10 w-10 sm:h-9 sm:w-9 inline-flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <Search className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleLegacyMode}
          aria-label={legacyMode ? 'Android 4.4.4 Hafif Modu Kapat' : 'Android 4.4.4 Hafif Modu Aç'}
          aria-pressed={legacyMode}
          title={
            legacyMode
              ? 'Android 4.4.4 Hafif Mod aktif (Düşük RAM, 1x kanvas, tek sayfa)'
              : 'Android 4.4.4 / Hafif Modu aç'
          }
          className={`h-10 sm:h-9 px-2 sm:px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            legacyMode
              ? 'bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-800'
              : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Zap className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden xl:inline">{legacyMode ? 'Hafif Mod Açık' : 'Hafif Mod'}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenModal('shortcuts')}
          aria-label="Klavye kısayolları"
          title="Klavye Kısayolları (?)"
          className="hidden md:inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <Keyboard className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleDark}
          aria-label={darkMode ? 'Açık temaya geç' : 'Koyu temaya geç'}
          title={darkMode ? 'Açık Tema' : 'Koyu Tema'}
          className="h-10 w-10 sm:h-9 sm:w-9 inline-flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenFile}
          aria-label="PDF dosyası aç"
          className="h-10 sm:h-9 px-2.5 sm:px-3 inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800/80 text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-700 whitespace-nowrap shrink-0 transition-colors"
        >
          <FolderOpen className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">PDF Aç</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenModal('export')}
          className="h-10 sm:h-9 px-3 sm:px-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 transition-colors"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Dışa Aktar</span>
        </button>
      </div>
    </header>
  );
};
