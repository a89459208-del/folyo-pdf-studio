import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FilePlus,
  FileText,
  Info,
  Plus,
  RotateCw,
  Scissors,
  Search,
  Trash2,
  X,
  ArrowUp,
  ArrowDown,
  MessageSquare,
} from 'lucide-react';
import type {
  Annotation,
  DocumentMeta,
  DocumentStats,
  ModalType,
  PageDescriptor,
  SearchMatch,
  SidebarTab,
} from '../types/pdf';
import type { PdfJsProxy } from '../utils/pdfEngine';
import { cancelCanvasRender, renderPageToCanvas } from '../utils/pdfEngine';
import { pointsToMm } from '../utils/pdfLogic';

const ANNOTATION_LABELS: Record<string, string> = {
  text: 'Metin',
  highlight: 'Vurgu',
  draw: 'Çizim',
  shape: 'Şekil',
  note: 'Not',
  signature: 'İmza',
  image: 'Görsel',
  redact: 'Sansür',
  stamp: 'Damga',
};

interface ThumbCanvasProps {
  page: PageDescriptor;
  proxy?: PdfJsProxy;
  legacyMode: boolean;
}

const ThumbnailCanvas: React.FC<ThumbCanvasProps> = ({ page, proxy, legacyMode }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (legacyMode || page.sourceId === 'blank' || !proxy || !canvasRef.current) return;
    let cancelled = false;
    const isRot = page.rotation === 90 || page.rotation === 270;
    const baseW = isRot ? page.heightPt : page.widthPt;
    const scale = 112 / Math.max(1, baseW);

    const canvas = canvasRef.current;
    renderPageToCanvas(proxy, page.sourcePageIndex, canvas, scale, page.rotation, 1).catch(
      () => {
        if (cancelled) return;
      }
    );

    return () => {
      cancelled = true;
      cancelCanvasRender(canvas);
    };
  }, [page.sourceId, page.sourcePageIndex, page.rotation, page.widthPt, page.heightPt, proxy, legacyMode]);

  if (legacyMode) {
    return (
      <div className="w-11 h-14 shrink-0 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 flex flex-col items-center justify-center text-[10px] font-mono text-zinc-500">
        <FileText className="w-4 h-4 mb-0.5 text-zinc-400" />
        <span>{page.rotation}°</span>
      </div>
    );
  }

  if (page.sourceId === 'blank') {
    return (
      <div className="w-16 h-[90px] shrink-0 rounded border border-zinc-300 dark:border-zinc-700 bg-white flex items-center justify-center text-[10px] text-zinc-400">
        Boş
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      className="max-w-[72px] max-h-[96px] rounded border border-zinc-200 dark:border-zinc-700 bg-white shrink-0"
    />
  );
};

interface SidebarProps {
  open: boolean;
  onCloseMobile: () => void;
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  pages: PageDescriptor[];
  proxies: Record<string, PdfJsProxy>;
  currentPage: number;
  onGoToPage: (idx: number) => void;
  onRotatePage: (idx: number) => void;
  onDuplicatePage: (idx: number) => void;
  onDeletePage: (idx: number) => void;
  onMovePage: (fromIdx: number, toIdx: number) => void;
  onAddBlankPage: () => void;
  onMergeFile: () => void;
  onOpenModal: (modal: ModalType) => void;
  annotations: Annotation[];
  onSelectAnnotation: (ann: Annotation) => void;
  onDeleteAnnotation: (id: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchMatches: SearchMatch[];
  stats: DocumentStats;
  meta: DocumentMeta;
  onCopyAllText: () => void;
  onDownloadText: () => void;
  legacyMode: boolean;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  onCloseMobile,
  activeTab,
  onTabChange,
  pages,
  proxies,
  currentPage,
  onGoToPage,
  onRotatePage,
  onDuplicatePage,
  onDeletePage,
  onMovePage,
  onAddBlankPage,
  onMergeFile,
  onOpenModal,
  annotations,
  onSelectAnnotation,
  onDeleteAnnotation,
  searchQuery,
  onSearchChange,
  searchMatches,
  stats,
  meta,
  onCopyAllText,
  onDownloadText,
  legacyMode,
  searchInputRef,
}) => {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [annFilter, setAnnFilter] = useState<string>('all');

  if (!open) return null;

  const filteredAnnotations =
    annFilter === 'all' ? annotations : annotations.filter((a) => a.type === annFilter);

  const pageNumberById: Record<string, number> = {};
  pages.forEach((p, idx) => {
    pageNumberById[p.id] = idx + 1;
  });

  const panelContent = (
    <aside
      aria-label="Belge paneli"
      className="w-[272px] max-w-[85vw] h-full shrink-0 border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171F] flex flex-col z-30"
    >
      {/* Header + Segmented Tabs */}
      <div className="p-2.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-1.5">
        <div
          role="tablist"
          aria-label="Kenar çubuğu sekmeleri"
          className="flex-1 grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/80"
        >
          {(
            [
              { id: 'pages', label: 'Sayfalar' },
              { id: 'annotations', label: 'Notlar' },
              { id: 'content', label: 'İçerik' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => onTabChange(tab.id)}
              className={`h-8 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              {tab.label}
              {tab.id === 'annotations' && annotations.length > 0 ? ' (' + annotations.length + ')' : ''}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Paneli kapat"
          className="md:hidden h-8 w-8 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto legacy-scroll p-2.5">
        {activeTab === 'pages' && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-1.5 pb-2 border-b border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={onAddBlankPage}
                className="h-9 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800/70 text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-700 inline-flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Boş Sayfa</span>
              </button>
              <button
                type="button"
                onClick={onMergeFile}
                className="h-9 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800/70 text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-700 inline-flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <FilePlus className="w-3.5 h-3.5" />
                <span>Birleştir</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenModal('split')}
                className="h-8 px-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 inline-flex items-center justify-center gap-1 whitespace-nowrap col-span-2"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Sayfa Böl / Çıkar</span>
              </button>
            </div>

            {legacyMode && (
              <p className="text-[11px] leading-snug text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-lg px-2.5 py-1.5">
                Hafif Mod aktif: Bellek tasarrufu için küçük resimler metin kartı olarak gösteriliyor.
              </p>
            )}

            <div className="flex flex-col gap-2">
              {pages.map((page, idx) => {
                const isActive = idx === currentPage;
                const annCount = annotations.filter((a) => a.pageId === page.id).length;
                return (
                  <div
                    key={page.id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIdx !== null && dragIdx !== idx) {
                        onMovePage(dragIdx, idx);
                      }
                      setDragIdx(null);
                    }}
                    className={`rounded-lg border p-2 transition-colors ${
                      isActive
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/50 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onGoToPage(idx)}
                      className="w-full flex items-center gap-2.5 text-left"
                    >
                      <ThumbnailCanvas
                        page={page}
                        proxy={proxies[page.sourceId]}
                        legacyMode={legacyMode}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold font-mono tabular-nums text-zinc-900 dark:text-white">
                            Sayfa {idx + 1}
                          </span>
                          {annCount > 0 && (
                            <span className="text-[11px] font-mono tabular-nums text-blue-600 dark:text-blue-400">
                              {annCount} ek
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono tabular-nums">
                          {pointsToMm(page.widthPt)} × {pointsToMm(page.heightPt)} mm
                        </p>
                        {page.sourceId === 'blank' && (
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Boş sayfa</p>
                        )}
                      </div>
                    </button>

                    <div className="mt-2 pt-1.5 border-t border-zinc-200/70 dark:border-zinc-800 flex items-center justify-between gap-0.5">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onMovePage(idx, Math.max(0, idx - 1))}
                          disabled={idx === 0}
                          aria-label={'Sayfa ' + (idx + 1) + ' yukarı taşı'}
                          className="h-7 w-7 inline-flex items-center justify-center rounded text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 disabled:opacity-25"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMovePage(idx, Math.min(pages.length - 1, idx + 1))}
                          disabled={idx === pages.length - 1}
                          aria-label={'Sayfa ' + (idx + 1) + ' aşağı taşı'}
                          className="h-7 w-7 inline-flex items-center justify-center rounded text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 disabled:opacity-25"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onRotatePage(idx)}
                          aria-label={'Sayfa ' + (idx + 1) + ' döndür'}
                          title="Döndür"
                          className="h-7 w-7 inline-flex items-center justify-center rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicatePage(idx)}
                          aria-label={'Sayfa ' + (idx + 1) + ' çoğalt'}
                          title="Çoğalt"
                          className="h-7 w-7 inline-flex items-center justify-center rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePage(idx)}
                          disabled={pages.length <= 1}
                          aria-label={'Sayfa ' + (idx + 1) + ' sil'}
                          title="Sil"
                          className="h-7 w-7 inline-flex items-center justify-center rounded text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-25"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'annotations' && (
          <div className="flex flex-col gap-2">
            <select
              aria-label="Açıklama türüne göre filtrele"
              value={annFilter}
              onChange={(e) => setAnnFilter(e.target.value)}
              className="h-8 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium"
            >
              <option value="all">Tüm Öğeler ({annotations.length})</option>
              <option value="text">Metinler</option>
              <option value="highlight">Vurgular</option>
              <option value="draw">Çizimler</option>
              <option value="note">Notlar</option>
              <option value="stamp">Damgalar</option>
              <option value="signature">İmzalar</option>
              <option value="redact">Sansürler</option>
            </select>

            {filteredAnnotations.length === 0 ? (
              <div className="py-10 px-3 text-center">
                <MessageSquare className="w-7 h-7 mx-auto mb-2 text-zinc-300 dark:text-zinc-600" />
                <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Henüz açıklama yok
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  Araç çubuğundan metin, vurgu, çizim, imza veya not ekleyebilirsiniz.
                </p>
              </div>
            ) : (
              filteredAnnotations.map((ann) => {
                const pgNum = pageNumberById[ann.pageId] || 1;
                const preview =
                  ann.type === 'text' || ann.type === 'note'
                    ? ann.text || '(Boş)'
                    : ann.type === 'stamp'
                      ? ann.stampText
                      : ann.type === 'signature'
                        ? ann.label || 'İmza'
                        : ann.type === 'redact'
                          ? 'Sansürlü alan'
                          : ANNOTATION_LABELS[ann.type] || ann.type;
                return (
                  <div
                    key={ann.id}
                    className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-2.5 flex items-start justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectAnnotation(ann)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                          {ANNOTATION_LABELS[ann.type] || ann.type}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">Sayfa {pgNum}</span>
                      </div>
                      <p className="text-xs text-zinc-700 dark:text-zinc-300 mt-1 line-clamp-2">
                        {preview}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAnnotation(ann.id)}
                      aria-label={'Açıklamayı sil: ' + preview}
                      className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded text-zinc-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === 'content' && (
          <div className="flex flex-col gap-4">
            {/* Search Box */}
            <div>
              <label htmlFor="pdf-search-input" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1.5">
                Belge İçinde Ara
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  id="pdf-search-input"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Kelime ara (ör. tasarım)..."
                  className="w-full h-9 pl-8 pr-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {searchQuery.trim() && (
                <div className="mt-2 flex flex-col gap-1.5">
                  <p className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {searchMatches.length === 0
                      ? 'Sonuç bulunamadı'
                      : searchMatches.reduce((acc, m) => acc + m.matchCount, 0) +
                        ' eşleşme (' +
                        searchMatches.length +
                        ' sayfa)'}
                  </p>
                  {searchMatches.map((m) => (
                    <button
                      key={m.pageId}
                      type="button"
                      onClick={() => onGoToPage(m.pageIndex)}
                      className="text-left p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 hover:border-blue-500 transition-colors"
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
                        <span>Sayfa {m.pageIndex + 1}</span>
                        <span>{m.matchCount}×</span>
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5 line-clamp-3">
                        {m.snippet}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Document Stats */}
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Belge Bilgisi
                </span>
                <button
                  type="button"
                  onClick={() => onOpenModal('metadata')}
                  className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                >
                  <Info className="w-3 h-3" />
                  <span>Düzenle</span>
                </button>
              </div>
              <dl className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
                <div className="py-1.5 flex justify-between gap-2">
                  <dt className="text-zinc-500 dark:text-zinc-400">Başlık</dt>
                  <dd className="text-zinc-900 dark:text-zinc-100 font-medium truncate max-w-[140px]">
                    {meta.title || 'Belirtilmedi'}
                  </dd>
                </div>
                <div className="py-1.5 flex justify-between gap-2">
                  <dt className="text-zinc-500 dark:text-zinc-400">Yazar</dt>
                  <dd className="text-zinc-900 dark:text-zinc-100 truncate max-w-[140px]">
                    {meta.author || 'Belirtilmedi'}
                  </dd>
                </div>
                <div className="py-1.5 flex justify-between gap-2">
                  <dt className="text-zinc-500 dark:text-zinc-400">Sayfa</dt>
                  <dd className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                    {stats.pageCount}
                  </dd>
                </div>
                <div className="py-1.5 flex justify-between gap-2">
                  <dt className="text-zinc-500 dark:text-zinc-400">Kelime</dt>
                  <dd className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                    {stats.wordCount.toLocaleString('tr-TR')}
                  </dd>
                </div>
                <div className="py-1.5 flex justify-between gap-2">
                  <dt className="text-zinc-500 dark:text-zinc-400">Okuma Süresi</dt>
                  <dd className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                    ~{stats.readingMinutes} dk
                  </dd>
                </div>
                <div className="py-1.5 flex justify-between gap-2">
                  <dt className="text-zinc-500 dark:text-zinc-400">Boyut</dt>
                  <dd className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                    {stats.fileSizeFormatted}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Text Extraction Actions */}
            <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={onCopyAllText}
                className="h-9 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Kopyala</span>
              </button>
              <button
                type="button"
                onClick={onDownloadText}
                className="h-9 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>TXT İndir</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop docked panel */}
      <div className="hidden md:flex h-full shrink-0">{panelContent}</div>

      {/* Mobile overlay drawer */}
      <div className="md:hidden fixed inset-0 z-40 flex">
        <div
          className="fixed inset-0 bg-black/40"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
        <div className="relative h-full z-10">{panelContent}</div>
      </div>
    </>
  );
};
