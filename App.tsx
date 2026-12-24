import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Upload,
  X,
} from 'lucide-react';
import type {
  Annotation,
  DocumentMeta,
  DocumentSnapshot,
  HeaderFooterConfig,
  ImageAnnotation,
  ModalType,
  PageDescriptor,
  PdfSourceEntry,
  ReadingFilter,
  SavedSignature,
  SidebarTab,
  ToolStyleSettings,
  ToolType,
  ViewMode,
  WatermarkConfig,
} from './types/pdf';
import {
  extractPageText,
  exportPageAsPngBlob,
  exportPdfBytes,
  inspectPdfPages,
  loadPdfProxy,
  triggerDownload,
} from './utils/pdfEngine';
import type { PdfJsProxy } from './utils/pdfEngine';
import {
  clamp,
  computeDocumentStats,
  createHistoryStack,
  createId,
  detectLegacyAndroid,
  pushHistory,
  reorderArray,
  rotateLeft,
  rotateRight,
  searchPagesText,
  stepRedo,
  stepUndo,
} from './utils/pdfLogic';
import { generateSamplePdf } from './utils/samplePdf';
import { safeGetJson, safeSetJson } from './utils/safeStorage';
import { TopBar } from './components/TopBar';
import { EditingToolbar } from './components/EditingToolbar';
import { ContextToolbar } from './components/ContextToolbar';
import { Sidebar } from './components/Sidebar';
import { PdfPageStage } from './components/PdfPageStage';
import { StudioModals } from './components/StudioModals';
import { AiAssistantPanel } from './components/AiAssistantPanel';

const DEFAULT_STYLE: ToolStyleSettings = {
  color: '#2563eb',
  highlightColor: '#fde047',
  fillColor: 'transparent',
  textBgColor: 'transparent',
  strokeWidth: 3,
  highlightWidth: 18,
  fontSize: 16,
  opacity: 1,
  bold: false,
  italic: false,
  textAlign: 'left',
  shapeKind: 'rect',
  stampPreset: 'ONAYLANDI',
};

const DEFAULT_WATERMARK: WatermarkConfig = {
  enabled: false,
  text: 'TASLAK',
  color: '#64748b',
  opacity: 0.22,
  fontSize: 64,
  angle: -32,
  tiled: false,
};

const DEFAULT_HEADER_FOOTER: HeaderFooterConfig = {
  enabled: false,
  position: 'bottom-center',
  format: 'slash',
  prefixText: '',
  color: '#52525b',
  fontSize: 10,
};

const SAVED_SIG_KEY = 'folyo_saved_signatures_v1';
const THEME_KEY = 'folyo_dark_mode_v1';
const LEGACY_KEY = 'folyo_legacy_mode_v1';

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => safeGetJson(THEME_KEY, false));
  const [legacyMode, setLegacyMode] = useState<boolean>(() => {
    const stored = safeGetJson<boolean | null>(LEGACY_KEY, null);
    if (typeof stored === 'boolean') return stored;
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    const mem = nav ? (nav as unknown as { deviceMemory?: number }).deviceMemory : undefined;
    return detectLegacyAndroid(nav?.userAgent, mem);
  });

  const [docName, setDocName] = useState('Urun_Stratejisi_2026.pdf');
  const [meta, setMeta] = useState<DocumentMeta>({
    title: '2026 Ürün Stratejisi ve Tasarım Raporu',
    author: 'Folyo Ürün Ekibi',
    subject: 'Örnek PDF Belgesi',
    keywords: 'strateji, tasarım, android 4.4.4, bütçe',
  });

  const [sources, setSources] = useState<Record<string, PdfSourceEntry>>({});
  const [proxies, setProxies] = useState<Record<string, PdfJsProxy>>({});
  const [totalBytes, setTotalBytes] = useState(0);
  const [pages, setPages] = useState<PageDescriptor[]>([]);
  const [pageTexts, setPageTexts] = useState<Record<string, string>>({});
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [history, setHistory] = useState(() => createHistoryStack(40));

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const [currentPage, setCurrentPage] = useState(0);
  const [zoom, setZoom] = useState(1.0);
  const [viewMode, setViewMode] = useState<ViewMode>('single');
  const [readingFilter, setReadingFilter] = useState<ReadingFilter>('none');

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('pages');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [activeTool, setActiveTool] = useState<ToolType>('select');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [styleSettings, setStyleSettings] = useState<ToolStyleSettings>(DEFAULT_STYLE);

  const [watermark, setWatermark] = useState<WatermarkConfig>(DEFAULT_WATERMARK);
  const [headerFooter, setHeaderFooter] = useState<HeaderFooterConfig>(DEFAULT_HEADER_FOOTER);
  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [savedSignatures, setSavedSignatures] = useState<SavedSignature[]>(() =>
    safeGetJson<SavedSignature[]>(SAVED_SIG_KEY, [])
  );

  const [pendingPlacement, setPendingPlacement] = useState<{
    pageId: string;
    x: number;
    y: number;
  } | null>(null);

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [presentationMode, setPresentationMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const openFileRef = useRef<HTMLInputElement>(null);
  const mergeFileRef = useRef<HTMLInputElement>(null);
  const imageFileRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const panStateRef = useRef<{ startX: number; startY: number; scrollLeft: number; scrollTop: number } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    safeSetJson(THEME_KEY, darkMode);
  }, [darkMode]);

  // Sync legacy Android 4.4.4 mode class on <html> and force single page view
  useEffect(() => {
    const root = document.documentElement;
    if (legacyMode) {
      root.classList.add('legacy-mode');
      setViewMode('single');
    } else {
      root.classList.remove('legacy-mode');
    }
    safeSetJson(LEGACY_KEY, legacyMode);
  }, [legacyMode]);

  // Compute responsive fit width zoom
  const fitWidth = useCallback(() => {
    const container = stageContainerRef.current;
    const page = pages[currentPage];
    if (!container || !page) return;
    const isRot = page.rotation === 90 || page.rotation === 270;
    const naturalW = isRot ? page.heightPt : page.widthPt;
    const padding = window.innerWidth < 640 ? 24 : 56;
    const availW = Math.max(240, container.clientWidth - padding);
    const targetZoom = clamp(availW / naturalW, 0.45, 1.25);
    setZoom(Math.round(targetZoom * 100) / 100);
  }, [pages, currentPage]);

  // Compute balanced initial zoom that frames the entire first page cleanly on desktop
  const fitInitialPage = useCallback(() => {
    const container = stageContainerRef.current;
    const page = pages[0];
    if (!container || !page) return;
    const isRot = page.rotation === 90 || page.rotation === 270;
    const naturalW = isRot ? page.heightPt : page.widthPt;
    const naturalH = isRot ? page.widthPt : page.heightPt;
    if (window.innerWidth < 768) {
      const target = clamp((container.clientWidth - 24) / naturalW, 0.45, 1.0);
      setZoom(Math.round(target * 100) / 100);
      return;
    }
    const availW = Math.max(320, container.clientWidth - 64);
    const availH = Math.max(400, container.clientHeight - 88);
    const target = clamp(Math.min(availW / naturalW, availH / naturalH), 0.55, 1.1);
    setZoom(Math.round(target * 100) / 100);
  }, [pages]);

  // Initial load of rich 4-page Turkish sample PDF
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setIsLoading(true);
        setLoadError(null);
        const sample = await generateSamplePdf();
        const sourceId = createId('src');
        const proxy = await loadPdfProxy(sample.bytes);
        const pageInfos = await inspectPdfPages(proxy);
        if (!active) return;

        const descriptors: PageDescriptor[] = pageInfos.map((info, idx) => ({
          id: createId('pg'),
          sourceId,
          sourcePageIndex: idx,
          rotation: info.rotation,
          widthPt: info.widthPt,
          heightPt: info.heightPt,
        }));

        const textMap: Record<string, string> = {};
        descriptors.forEach((d, idx) => {
          textMap[d.id] = sample.pageTexts[idx] || '';
        });

        setDocName(sample.name);
        setSources({ [sourceId]: { id: sourceId, name: sample.name, bytes: sample.bytes } });
        setProxies({ [sourceId]: proxy });
        setTotalBytes(sample.bytes.byteLength);
        setPages(descriptors);
        setPageTexts(textMap);
        setAnnotations([]);
        setHistory(createHistoryStack(40));
        setCurrentPage(0);
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : 'Örnek PDF yüklenirken bir hata oluştu.'
        );
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Auto-fit once pages arrive so the first page frames cleanly inside the viewport
  const hasFittedOnce = useRef(false);
  useEffect(() => {
    if (pages.length > 0 && !hasFittedOnce.current) {
      hasFittedOnce.current = true;
      fitInitialPage();
    }
  }, [pages.length, fitInitialPage]);

  // Cleanup speech on unmount
  useEffect(() => {
    return () => {
      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // ignore
      }
    };
  }, []);

  const currentSnapshot = useCallback(
    (): DocumentSnapshot => ({ pages, annotations }),
    [pages, annotations]
  );

  const commitSnapshot = useCallback(
    (nextPages: PageDescriptor[], nextAnnotations: Annotation[]) => {
      setHistory((prev) => pushHistory(prev, { pages, annotations }));
      setPages(nextPages);
      setAnnotations(nextAnnotations);
    },
    [pages, annotations]
  );

  const handleUndo = useCallback(() => {
    const res = stepUndo(history, currentSnapshot());
    if (!res) return;
    setHistory(res.stack);
    setPages(res.snapshot.pages);
    setAnnotations(res.snapshot.annotations);
    setSelectedId(null);
    showToast('Geri alındı');
  }, [history, currentSnapshot, showToast]);

  const handleRedo = useCallback(() => {
    const res = stepRedo(history, currentSnapshot());
    if (!res) return;
    setHistory(res.stack);
    setPages(res.snapshot.pages);
    setAnnotations(res.snapshot.annotations);
    setSelectedId(null);
    showToast('İleri alındı');
  }, [history, currentSnapshot, showToast]);

  const loadLocalPdfFile = async (file: File, merge: boolean) => {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      showToast('Lütfen geçerli bir PDF dosyası seçin.');
      return;
    }
    try {
      setIsLoading(true);
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const sourceId = createId('src');
      const proxy = await loadPdfProxy(bytes);
      const infos = await inspectPdfPages(proxy);

      const newDescriptors: PageDescriptor[] = infos.map((info, idx) => ({
        id: createId('pg'),
        sourceId,
        sourcePageIndex: idx,
        rotation: info.rotation,
        widthPt: info.widthPt,
        heightPt: info.heightPt,
      }));

      const newTexts: Record<string, string> = {};
      for (let i = 0; i < newDescriptors.length; i += 1) {
        newTexts[newDescriptors[i].id] = await extractPageText(proxy, i);
      }

      if (merge) {
        setSources((prev) => ({ ...prev, [sourceId]: { id: sourceId, name: file.name, bytes } }));
        setProxies((prev) => ({ ...prev, [sourceId]: proxy }));
        setTotalBytes((b) => b + bytes.byteLength);
        setPageTexts((prev) => ({ ...prev, ...newTexts }));
        commitSnapshot(pages.concat(newDescriptors), annotations);
        showToast(file.name + ' eklendi (' + newDescriptors.length + ' sayfa)');
      } else {
        setDocName(file.name);
        setMeta({
          title: file.name.replace(/\.pdf$/i, ''),
          author: '',
          subject: '',
          keywords: '',
        });
        setSources({ [sourceId]: { id: sourceId, name: file.name, bytes } });
        setProxies({ [sourceId]: proxy });
        setTotalBytes(bytes.byteLength);
        setPageTexts(newTexts);
        setPages(newDescriptors);
        setAnnotations([]);
        setHistory(createHistoryStack(40));
        setCurrentPage(0);
        setSelectedId(null);
        hasFittedOnce.current = false;
        showToast(file.name + ' açıldı');
      }
    } catch {
      showToast('PDF dosyası okunamadı. Şifreli veya bozuk olabilir.');
    } finally {
      setIsLoading(false);
    }
  };

  // Page operations
  const handleRotatePage = (idx: number, dir: 'left' | 'right' = 'right') => {
    const nextPages = pages.map((p, i) =>
      i === idx
        ? { ...p, rotation: dir === 'right' ? rotateRight(p.rotation) : rotateLeft(p.rotation) }
        : p
    );
    commitSnapshot(nextPages, annotations);
  };

  const handleDuplicatePage = (idx: number) => {
    const target = pages[idx];
    if (!target) return;
    const copyId = createId('pg');
    const copy: PageDescriptor = { ...target, id: copyId };
    const nextPages = pages.slice();
    nextPages.splice(idx + 1, 0, copy);
    if (pageTexts[target.id]) {
      setPageTexts((prev) => ({ ...prev, [copyId]: prev[target.id] }));
    }
    commitSnapshot(nextPages, annotations);
    setCurrentPage(idx + 1);
    showToast('Sayfa çoğaltıldı');
  };

  const handleDeletePage = (idx: number) => {
    if (pages.length <= 1) return;
    const removed = pages[idx];
    const nextPages = pages.filter((_, i) => i !== idx);
    const nextAnns = annotations.filter((a) => a.pageId !== removed.id);
    commitSnapshot(nextPages, nextAnns);
    setCurrentPage(clamp(currentPage, 0, nextPages.length - 1));
    showToast('Sayfa silindi');
  };

  const handleMovePage = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    const nextPages = reorderArray(pages, fromIdx, toIdx);
    commitSnapshot(nextPages, annotations);
    setCurrentPage(toIdx);
  };

  const handleAddBlankPage = () => {
    const newId = createId('pg');
    const blank: PageDescriptor = {
      id: newId,
      sourceId: 'blank',
      sourcePageIndex: 0,
      rotation: 0,
      widthPt: 595.28,
      heightPt: 841.89,
    };
    const nextPages = pages.slice();
    nextPages.splice(currentPage + 1, 0, blank);
    commitSnapshot(nextPages, annotations);
    setCurrentPage(currentPage + 1);
    showToast('Boş sayfa eklendi');
  };

  // Annotation operations
  const handleAddAnnotation = (ann: Annotation) => {
    commitSnapshot(pages, annotations.concat([ann]));
  };

  const handleUpdateAnnotation = (id: string, patch: Partial<Annotation>, recordHistory = true) => {
    const nextAnns = annotations.map((a) => (a.id === id ? ({ ...a, ...patch } as Annotation) : a));
    if (recordHistory) {
      commitSnapshot(pages, nextAnns);
    } else {
      setAnnotations(nextAnns);
    }
  };

  const handleDeleteAnnotation = (id: string) => {
    commitSnapshot(
      pages,
      annotations.filter((a) => a.id !== id)
    );
    if (selectedId === id) setSelectedId(null);
  };

  const handleDuplicateSelected = () => {
    const found = annotations.find((a) => a.id === selectedId);
    if (!found) return;
    const copyId = createId('dup');
    const copy =
      'x' in found
        ? ({
            ...found,
            id: copyId,
            x: clamp(found.x + 0.03, 0, 0.9),
            y: clamp(found.y + 0.03, 0, 0.9),
          } as Annotation)
        : ({ ...found, id: copyId } as Annotation);
    commitSnapshot(pages, annotations.concat([copy]));
    setSelectedId(copyId);
    showToast('Öğe çoğaltıldı');
  };

  const handleSelectTool = (tool: ToolType) => {
    if (tool === 'signature') {
      const targetPage = pages[currentPage];
      if (targetPage) {
        setPendingPlacement({ pageId: targetPage.id, x: 0.35, y: 0.65 });
      }
      setActiveModal('signature');
      return;
    }
    if (tool === 'image') {
      const targetPage = pages[currentPage];
      if (targetPage) {
        setPendingPlacement({ pageId: targetPage.id, x: 0.3, y: 0.3 });
      }
      imageFileRef.current?.click();
      return;
    }
    setActiveTool(tool);
  };

  const handleInsertSignature = (dataUrl: string, label: string) => {
    const targetPageId = pendingPlacement?.pageId || pages[currentPage]?.id;
    if (!targetPageId) return;
    const id = createId('sig');
    const ann: ImageAnnotation = {
      id,
      pageId: targetPageId,
      type: 'signature',
      x: clamp((pendingPlacement?.x ?? 0.35) - 0.12, 0.02, 0.72),
      y: clamp((pendingPlacement?.y ?? 0.65) - 0.05, 0.02, 0.86),
      width: 0.24,
      height: 0.09,
      dataUrl,
      label,
      color: '#0f172a',
      opacity: 1,
      createdAt: Date.now(),
    };
    handleAddAnnotation(ann);
    setSelectedId(id);
    setActiveTool('select');
    setActiveModal(null);
    setPendingPlacement(null);
    showToast('İmza sayfaya eklendi');
  };

  const handleImageFileSelected = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const targetPageId = pendingPlacement?.pageId || pages[currentPage]?.id;
      if (!targetPageId) return;
      const id = createId('img');
      const ann: ImageAnnotation = {
        id,
        pageId: targetPageId,
        type: 'image',
        x: clamp((pendingPlacement?.x ?? 0.3) - 0.14, 0.02, 0.68),
        y: clamp((pendingPlacement?.y ?? 0.3) - 0.1, 0.02, 0.78),
        width: 0.28,
        height: 0.2,
        dataUrl: reader.result,
        label: file.name,
        color: '#000000',
        opacity: 1,
        createdAt: Date.now(),
      };
      handleAddAnnotation(ann);
      setSelectedId(id);
      setActiveTool('select');
      setPendingPlacement(null);
      showToast('Görsel eklendi');
    };
    reader.readAsDataURL(file);
  };

  // Export handlers
  const handleExportPdf = async (opts: {
    flatten: boolean;
    dpiScale: number;
    pageIndices?: number[];
    filenameSuffix?: string;
  }) => {
    try {
      setIsExporting(true);
      const bytes = await exportPdfBytes({
        pages,
        sources,
        proxies,
        annotations,
        meta,
        watermark,
        headerFooter,
        flatten: opts.flatten,
        dpiScale: opts.dpiScale,
        pageIndices: opts.pageIndices,
      });
      const pdfCopy = new Uint8Array(bytes.byteLength);
      pdfCopy.set(bytes);
      const blob = new Blob([pdfCopy.buffer], { type: 'application/pdf' });
      const base = docName.replace(/\.pdf$/i, '');
      const outName = base + (opts.filenameSuffix || '_duzenlenmis') + '.pdf';
      triggerDownload(blob, outName);
      setActiveModal(null);
      showToast(outName + ' indiriliyor');
    } catch {
      showToast('PDF dışa aktarılırken bir hata oluştu.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportCurrentPng = async () => {
    const desc = pages[currentPage];
    if (!desc) return;
    try {
      const blob = await exportPageAsPngBlob(
        desc,
        proxies[desc.sourceId],
        annotations.filter((a) => a.pageId === desc.id),
        currentPage + 1,
        pages.length,
        watermark,
        headerFooter,
        legacyMode ? 1 : 2
      );
      const base = docName.replace(/\.pdf$/i, '');
      triggerDownload(blob, base + '_sayfa_' + (currentPage + 1) + '.png');
      showToast('PNG görsel indiriliyor');
    } catch {
      showToast('PNG oluşturulamadı.');
    }
  };

  const handleExportText = () => {
    const combined = pages
      .map((p, idx) => '--- Sayfa ' + (idx + 1) + ' ---\n' + (pageTexts[p.id] || ''))
      .join('\n\n');
    const blob = new Blob([combined], { type: 'text/plain;charset=utf-8' });
    triggerDownload(blob, docName.replace(/\.pdf$/i, '') + '.txt');
    showToast('Metin dosyası indiriliyor');
  };

  const handleCopyAllText = async () => {
    const combined = pages.map((p) => pageTexts[p.id] || '').join('\n\n').trim();
    if (!combined) {
      showToast('Kopyalanacak metin bulunamadı.');
      return;
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(combined);
        showToast('Tüm metin panoya kopyalandı');
      } else {
        showToast('Panoya kopyalama bu tarayıcıda desteklenmiyor.');
      }
    } catch {
      showToast('Metin kopyalanamadı.');
    }
  };

  const handlePrint = async () => {
    try {
      setIsExporting(true);
      const bytes = await exportPdfBytes({
        pages,
        sources,
        proxies,
        annotations,
        meta,
        watermark,
        headerFooter,
        flatten: true,
        dpiScale: legacyMode ? 1 : 1.5,
      });
      const pdfCopy = new Uint8Array(bytes.byteLength);
      pdfCopy.set(bytes);
      const blob = new Blob([pdfCopy.buffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.src = url;
      document.body.appendChild(iframe);
      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          triggerDownload(blob, docName);
        }
        setTimeout(() => {
          document.body.removeChild(iframe);
          URL.revokeObjectURL(url);
        }, 60000);
      };
      setActiveModal(null);
    } catch {
      showToast('Yazdırma hazırlanamadı.');
    } finally {
      setIsExporting(false);
    }
  };

  // Turkish Text-to-Speech read aloud
  const handleToggleSpeak = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      showToast('Sesli okuma bu cihaz/tarayıcı sürümünde desteklenmiyor.');
      return;
    }
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    const current = pages[currentPage];
    const txt = current ? (pageTexts[current.id] || '').trim() : '';
    if (!txt) {
      showToast('Bu sayfada okunabilecek metin bulunamadı.');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(txt);
    utter.lang = 'tr-TR';
    utter.rate = 1.0;
    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (!inInput) {
          e.preventDefault();
          handleUndo();
        }
        return;
      }
      if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        if (!inInput) {
          e.preventDefault();
          handleRedo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSidebarOpen(true);
        setSidebarTab('content');
        setTimeout(() => searchInputRef.current?.focus(), 60);
        return;
      }

      if (e.key === 'Escape') {
        if (presentationMode) setPresentationMode(false);
        else if (activeModal) setActiveModal(null);
        else setSelectedId(null);
        return;
      }

      if (inInput || activeModal) return;

      const k = e.key.toLowerCase();
      if (k === 'v') setActiveTool('select');
      else if (k === 'h') setActiveTool('pan');
      else if (k === 't') setActiveTool('text');
      else if (k === 'm') setActiveTool('highlight');
      else if (k === 'p') setActiveTool('draw');
      else if (k === 'r') setActiveTool('shape');
      else if (k === 'n') setActiveTool('note');
      else if (k === 'd') setActiveTool('stamp');
      else if (k === 's') handleSelectTool('signature');
      else if (k === 'x') setActiveTool('redact');
      else if (k === '?') setActiveModal('shortcuts');
      else if (e.key === 'ArrowRight') setCurrentPage((p) => Math.min(pages.length - 1, p + 1));
      else if (e.key === 'ArrowLeft') setCurrentPage((p) => Math.max(0, p - 1));
      else if (e.key === '+' || e.key === '=') setZoom((z) => clamp(z + 0.15, 0.4, 2.5));
      else if (e.key === '-') setZoom((z) => clamp(z - 0.15, 0.4, 2.5));
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        handleDeleteAnnotation(selectedId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Search & Stats derived values
  const searchMatches = useMemo(
    () =>
      searchPagesText(
        pages.map((p) => ({ pageId: p.id, text: pageTexts[p.id] || '' })),
        searchQuery
      ),
    [pages, pageTexts, searchQuery]
  );

  const docStats = useMemo(
    () =>
      computeDocumentStats(
        pages.map((p) => pageTexts[p.id] || ''),
        pages.length,
        totalBytes
      ),
    [pages, pageTexts, totalBytes]
  );

  const selectedAnnotation = useMemo(
    () => annotations.find((a) => a.id === selectedId) || null,
    [annotations, selectedId]
  );

  const hasRedactions = useMemo(
    () => annotations.some((a) => a.type === 'redact'),
    [annotations]
  );

  const visiblePages = useMemo(() => {
    if (presentationMode) return pages[currentPage] ? [{ page: pages[currentPage], idx: currentPage }] : [];
    if (legacyMode || viewMode === 'single') {
      return pages[currentPage] ? [{ page: pages[currentPage], idx: currentPage }] : [];
    }
    if (viewMode === 'spread') {
      const start = currentPage % 2 === 0 ? currentPage : currentPage - 1;
      const slice = [];
      if (pages[start]) slice.push({ page: pages[start], idx: start });
      if (pages[start + 1]) slice.push({ page: pages[start + 1], idx: start + 1 });
      return slice;
    }
    return pages.map((page, idx) => ({ page, idx }));
  }, [pages, currentPage, viewMode, legacyMode, presentationMode]);

  return (
    <div
      className="h-screen w-screen overflow-hidden flex flex-col bg-zinc-100 dark:bg-[#0D0F14] text-zinc-900 dark:text-zinc-100"
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDraggingFile) setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        const file = e.dataTransfer.files?.[0];
        if (file) loadLocalPdfFile(file, false);
      }}
    >
      {/* Hidden File Inputs */}
      <input
        ref={openFileRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadLocalPdfFile(f, false);
          e.target.value = '';
        }}
      />
      <input
        ref={mergeFileRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadLocalPdfFile(f, true);
          e.target.value = '';
        }}
      />
      <input
        ref={imageFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImageFileSelected(f);
          e.target.value = '';
        }}
      />

      {!presentationMode && (
        <>
          <TopBar
            docName={docName}
            onRenameDoc={setDocName}
            sidebarOpen={sidebarOpen}
            onToggleSidebar={() => setSidebarOpen((o) => !o)}
            canUndo={history.past.length > 0}
            canRedo={history.future.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onOpenFile={() => openFileRef.current?.click()}
            onOpenModal={setActiveModal}
            onOpenSearch={() => {
              setSidebarOpen(true);
              setSidebarTab('content');
              setTimeout(() => searchInputRef.current?.focus(), 60);
            }}
            darkMode={darkMode}
            onToggleDark={() => setDarkMode((d) => !d)}
            legacyMode={legacyMode}
            onToggleLegacyMode={() => {
              setLegacyMode((prev) => {
                const next = !prev;
                showToast(
                  next
                    ? 'Android 4.4.4 Hafif Mod açıldı (1x bellek, tek sayfa)'
                    : 'Standart yüksek çözünürlüklü mod açıldı'
                );
                return next;
              });
            }}
            assistantOpen={assistantOpen}
            onToggleAssistant={() => {
              setAssistantOpen((prev) => {
                const next = !prev;
                if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setSidebarOpen(false);
                }
                return next;
              });
            }}
          />

          <EditingToolbar
            activeTool={activeTool}
            onSelectTool={handleSelectTool}
            selectedAnnotation={selectedAnnotation}
            styleSettings={styleSettings}
            onChangeStyle={(patch) => setStyleSettings((prev) => ({ ...prev, ...patch }))}
            onUpdateSelected={(patch) => {
              if (selectedId) handleUpdateAnnotation(selectedId, patch, true);
            }}
            onDeleteSelected={() => {
              if (selectedId) handleDeleteAnnotation(selectedId);
            }}
            onDuplicateSelected={handleDuplicateSelected}
            onAddBlankPage={handleAddBlankPage}
            onMergeFile={() => mergeFileRef.current?.click()}
            onDeleteCurrentPage={() => handleDeletePage(currentPage)}
            onRotateCurrentPage={() => handleRotatePage(currentPage, 'right')}
            canDeletePage={pages.length > 1}
            onClearPageAnnotations={() => {
              const target = pages[currentPage];
              if (!target) return;
              const nextAnns = annotations.filter((a) => a.pageId !== target.id);
              commitSnapshot(pages, nextAnns);
              setSelectedId(null);
              showToast('Bu sayfadaki eklemeler temizlendi');
            }}
            currentPageAnnCount={
              pages[currentPage]
                ? annotations.filter((a) => a.pageId === pages[currentPage].id).length
                : 0
            }
            onOpenModal={setActiveModal}
            watermarkEnabled={watermark.enabled}
            headerFooterEnabled={headerFooter.enabled}
          />
        </>
      )}

      {/* Main Studio Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {!presentationMode && (
          <Sidebar
            open={sidebarOpen}
            onCloseMobile={() => setSidebarOpen(false)}
            activeTab={sidebarTab}
            onTabChange={setSidebarTab}
            pages={pages}
            proxies={proxies}
            currentPage={currentPage}
            onGoToPage={(idx) => {
              setCurrentPage(idx);
              if (window.innerWidth < 768) setSidebarOpen(false);
            }}
            onRotatePage={(idx) => handleRotatePage(idx, 'right')}
            onDuplicatePage={handleDuplicatePage}
            onDeletePage={handleDeletePage}
            onMovePage={handleMovePage}
            onAddBlankPage={handleAddBlankPage}
            onMergeFile={() => mergeFileRef.current?.click()}
            onOpenModal={setActiveModal}
            annotations={annotations}
            onSelectAnnotation={(ann) => {
              const pIdx = pages.findIndex((p) => p.id === ann.pageId);
              if (pIdx !== -1) setCurrentPage(pIdx);
              setSelectedId(ann.id);
              setActiveTool('select');
            }}
            onDeleteAnnotation={handleDeleteAnnotation}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            searchMatches={searchMatches}
            stats={docStats}
            meta={meta}
            onCopyAllText={handleCopyAllText}
            onDownloadText={handleExportText}
            legacyMode={legacyMode}
            searchInputRef={searchInputRef}
          />
        )}

        {/* PDF Canvas Desk */}
        <main
          ref={stageContainerRef}
          aria-label="PDF çalışma alanı"
          onMouseDown={(e) => {
            if (activeTool !== 'pan' || !stageContainerRef.current) return;
            panStateRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              scrollLeft: stageContainerRef.current.scrollLeft,
              scrollTop: stageContainerRef.current.scrollTop,
            };
          }}
          onMouseMove={(e) => {
            if (!panStateRef.current || !stageContainerRef.current) return;
            stageContainerRef.current.scrollLeft =
              panStateRef.current.scrollLeft - (e.clientX - panStateRef.current.startX);
            stageContainerRef.current.scrollTop =
              panStateRef.current.scrollTop - (e.clientY - panStateRef.current.startY);
          }}
          onMouseUp={() => {
            panStateRef.current = null;
          }}
          onMouseLeave={() => {
            panStateRef.current = null;
          }}
          className={`flex-1 min-w-0 h-full overflow-auto legacy-scroll p-3 sm:p-6 md:p-8 flex flex-col items-center ${
            presentationMode ? 'bg-zinc-950 justify-center' : 'bg-[#ECEEF2] dark:bg-[#0D0F14]'
          }`}
        >
          {isLoading ? (
            <div className="my-auto flex flex-col items-center gap-3 text-center p-8">
              <div className="w-10 h-10 rounded-full border-2 border-zinc-300 dark:border-zinc-700 border-t-blue-600 animate-spin" />
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                PDF hazırlanıyor...
              </p>
            </div>
          ) : loadError ? (
            <div className="my-auto max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 text-center">
              <FileText className="w-8 h-8 mx-auto mb-2 text-red-500" />
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">{loadError}</p>
              <button
                type="button"
                onClick={() => openFileRef.current?.click()}
                className="mt-4 h-9 px-4 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                PDF Dosyası Aç
              </button>
            </div>
          ) : (
            <div
              className={`flex gap-6 ${
                viewMode === 'spread' && !legacyMode && !presentationMode
                  ? 'flex-row flex-wrap justify-center items-start'
                  : 'flex-col items-center'
              }`}
            >
              {visiblePages.map(({ page, idx }) => (
                <PdfPageStage
                  key={page.id}
                  page={page}
                  pageNumber={idx + 1}
                  totalPages={pages.length}
                  proxy={proxies[page.sourceId]}
                  zoom={zoom}
                  readingFilter={readingFilter}
                  legacyMode={legacyMode}
                  activeTool={presentationMode ? 'pan' : activeTool}
                  annotations={annotations.filter((a) => a.pageId === page.id)}
                  selectedId={presentationMode ? null : selectedId}
                  onSelectAnnotation={setSelectedId}
                  onAddAnnotation={handleAddAnnotation}
                  onUpdateAnnotation={handleUpdateAnnotation}
                  onDeleteAnnotation={handleDeleteAnnotation}
                  styleSettings={styleSettings}
                  watermark={watermark}
                  headerFooter={headerFooter}
                  isActivePage={idx === currentPage}
                  onFocusPage={() => setCurrentPage(idx)}
                  onRequestSignature={(pageId, x, y) => {
                    setPendingPlacement({ pageId, x, y });
                    setActiveModal('signature');
                  }}
                  onRequestImage={(pageId, x, y) => {
                    setPendingPlacement({ pageId, x, y });
                    imageFileRef.current?.click();
                  }}
                />
              ))}
            </div>
          )}

          {/* Presentation Floating Controls */}
          {presentationMode && (
            <div className="fixed bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-900/95 text-white border border-zinc-700 shadow-2xl z-50">
              <button
                type="button"
                aria-label="Önceki slayt"
                disabled={currentPage <= 0}
                onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg hover:bg-zinc-800 disabled:opacity-30"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs font-mono tabular-nums">
                {currentPage + 1} / {pages.length}
              </span>
              <button
                type="button"
                aria-label="Sonraki slayt"
                disabled={currentPage >= pages.length - 1}
                onClick={() => setCurrentPage((p) => Math.min(pages.length - 1, p + 1))}
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg hover:bg-zinc-800 disabled:opacity-30"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Sunum modundan çık"
                onClick={() => setPresentationMode(false)}
                className="ml-2 h-9 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Çık</span>
              </button>
            </div>
          )}
        </main>

        {/* Drag-and-Drop Overlay */}
        {isDraggingFile && (
          <div className="absolute inset-0 z-50 bg-blue-600/15 border-2 border-dashed border-blue-600 flex items-center justify-center pointer-events-none">
            <div className="bg-white dark:bg-zinc-900 px-8 py-6 rounded-xl shadow-xl text-center">
              <Upload className="w-8 h-8 mx-auto mb-2 text-blue-600" />
              <p className="text-sm font-bold text-zinc-900 dark:text-white">
                PDF dosyasını buraya bırakın
              </p>
              <p className="text-xs text-zinc-500 mt-1">Anında görüntüle ve düzenle</p>
            </div>
          </div>
        )}

        {/* Right AI Assistant Panel */}
        {!presentationMode && (
          <AiAssistantPanel
            open={assistantOpen}
            onClose={() => setAssistantOpen(false)}
            docTitle={docName}
            allText={pages
              .map((p, i) => '--- Sayfa ' + (i + 1) + ' ---\n' + (pageTexts[p.id] || ''))
              .join('\n\n')}
            currentPageText={pages[currentPage] ? pageTexts[pages[currentPage].id] || '' : ''}
            currentPageNumber={currentPage + 1}
            onAddNoteToPage={(txt) => {
              const target = pages[currentPage];
              if (!target) return;
              handleAddAnnotation({
                id: createId('note'),
                pageId: target.id,
                type: 'note',
                x: 0.88,
                y: 0.14,
                text: txt.slice(0, 1200),
                author: 'Belge Asistanı',
                color: '#facc15',
                opacity: 1,
                createdAt: Date.now(),
              });
              showToast('Özet yapışkan not olarak sayfaya eklendi');
            }}
            onAddTextBoxToPage={(txt) => {
              const target = pages[currentPage];
              if (!target) return;
              const id = createId('txt');
              handleAddAnnotation({
                id,
                pageId: target.id,
                type: 'text',
                x: 0.08,
                y: 0.12,
                width: 0.84,
                height: 0.14,
                text: txt.slice(0, 1600),
                color: '#09090b',
                opacity: 1,
                fontSize: 12,
                bold: false,
                italic: false,
                bgColor: '#ffffff',
                align: 'left',
                createdAt: Date.now(),
              });
              setSelectedId(id);
              setActiveTool('select');
              showToast('Çeviri metin kutusu olarak sayfaya eklendi');
            }}
            onCopyText={async (txt) => {
              try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                  await navigator.clipboard.writeText(txt);
                  showToast('Panoya kopyalandı');
                }
              } catch {
                showToast('Kopyalanamadı');
              }
            }}
          />
        )}
      </div>

      {/* Bottom Viewport Bar */}
      {!presentationMode && (
        <ContextToolbar
          currentPage={currentPage}
          totalPages={pages.length}
          onGoToPage={setCurrentPage}
          zoom={zoom}
          onSetZoom={setZoom}
          onFitWidth={fitWidth}
          onRotatePage={(dir) => handleRotatePage(currentPage, dir)}
          viewMode={viewMode}
          onSetViewMode={setViewMode}
          readingFilter={readingFilter}
          onSetReadingFilter={setReadingFilter}
          isSpeaking={isSpeaking}
          onToggleSpeak={handleToggleSpeak}
          onTogglePresentation={() => {
            setSelectedId(null);
            setPresentationMode(true);
          }}
          legacyMode={legacyMode}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold shadow-lg whitespace-nowrap"
        >
          {toast}
        </div>
      )}

      {/* Modals */}
      <StudioModals
        activeModal={activeModal}
        onClose={() => setActiveModal(null)}
        pages={pages}
        proxies={proxies}
        legacyMode={legacyMode}
        watermark={watermark}
        onChangeWatermark={(patch) => setWatermark((prev) => ({ ...prev, ...patch }))}
        headerFooter={headerFooter}
        onChangeHeaderFooter={(patch) => setHeaderFooter((prev) => ({ ...prev, ...patch }))}
        meta={meta}
        onChangeMeta={(patch) => setMeta((prev) => ({ ...prev, ...patch }))}
        savedSignatures={savedSignatures}
        onSaveSignature={(sig) => {
          const next = [sig].concat(savedSignatures).slice(0, 8);
          setSavedSignatures(next);
          safeSetJson(SAVED_SIG_KEY, next);
        }}
        onDeleteSignature={(id) => {
          const next = savedSignatures.filter((s) => s.id !== id);
          setSavedSignatures(next);
          safeSetJson(SAVED_SIG_KEY, next);
        }}
        onInsertSignature={handleInsertSignature}
        onExportPdf={handleExportPdf}
        onExportCurrentPng={handleExportCurrentPng}
        onExportText={handleExportText}
        onPrint={handlePrint}
        isExporting={isExporting}
        onMovePage={handleMovePage}
        onRotatePage={(idx) => handleRotatePage(idx, 'right')}
        onDuplicatePage={handleDuplicatePage}
        onDeletePage={handleDeletePage}
        onAddBlankPage={handleAddBlankPage}
        onMergeFile={() => mergeFileRef.current?.click()}
        hasRedactions={hasRedactions}
      />
    </div>
  );
}
