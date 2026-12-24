import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Trash2, X } from 'lucide-react';
import type {
  Annotation,
  HeaderFooterConfig,
  NormalizedPoint,
  PageDescriptor,
  ReadingFilter,
  ShapeAnnotation,
  StrokeAnnotation,
  TextAnnotation,
  ToolStyleSettings,
  ToolType,
  WatermarkConfig,
} from '../types/pdf';
import type { PdfJsProxy } from '../utils/pdfEngine';
import { cancelCanvasRender, renderPageToCanvas } from '../utils/pdfEngine';
import {
  clamp,
  createId,
  formatPageNumber,
  getEffectiveRenderDpr,
  pointsToSvgPath,
  simplifyStrokePoints,
} from '../utils/pdfLogic';

interface PdfPageStageProps {
  page: PageDescriptor;
  pageNumber: number; // 1-based
  totalPages: number;
  proxy?: PdfJsProxy;
  zoom: number;
  readingFilter: ReadingFilter;
  legacyMode: boolean;
  activeTool: ToolType;
  annotations: Annotation[];
  selectedId: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (ann: Annotation) => void;
  onUpdateAnnotation: (id: string, patch: Partial<Annotation>, recordHistory?: boolean) => void;
  onDeleteAnnotation: (id: string) => void;
  styleSettings: ToolStyleSettings;
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  isActivePage: boolean;
  onFocusPage: () => void;
  onRequestSignature: (pageId: string, normX: number, normY: number) => void;
  onRequestImage: (pageId: string, normX: number, normY: number) => void;
  searchHighlight?: string;
}

type InteractionState =
  | null
  | { kind: 'stroke'; points: NormalizedPoint[] }
  | { kind: 'box'; start: NormalizedPoint; current: NormalizedPoint }
  | {
      kind: 'drag';
      id: string;
      startMouse: NormalizedPoint;
      origX: number;
      origY: number;
    }
  | {
      kind: 'resize';
      id: string;
      startMouse: NormalizedPoint;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
    };

export const PdfPageStage: React.FC<PdfPageStageProps> = ({
  page,
  pageNumber,
  totalPages,
  proxy,
  zoom,
  readingFilter,
  legacyMode,
  activeTool,
  annotations,
  selectedId,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  styleSettings,
  watermark,
  headerFooter,
  isActivePage,
  onFocusPage,
  onRequestSignature,
  onRequestImage,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);
  const [interaction, setInteraction] = useState<InteractionState>(null);

  const isRotSideways = page.rotation === 90 || page.rotation === 270;
  const displayW = Math.round((isRotSideways ? page.heightPt : page.widthPt) * zoom);
  const displayH = Math.round((isRotSideways ? page.widthPt : page.heightPt) * zoom);
  const unitScale = displayW / 600;

  // Render PDF canvas bitmap
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;

    if (page.sourceId === 'blank') {
      const dpr = getEffectiveRenderDpr(window.devicePixelRatio || 1, legacyMode);
      canvas.width = Math.max(1, Math.round(displayW * dpr));
      canvas.height = Math.max(1, Math.round(displayH * dpr));
      canvas.style.width = displayW + 'px';
      canvas.style.height = displayH + 'px';
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      setRenderError(null);
      return;
    }

    if (!proxy) return;

    const dpr = getEffectiveRenderDpr(window.devicePixelRatio || 1, legacyMode);
    setRenderError(null);
    renderPageToCanvas(proxy, page.sourcePageIndex, canvas, zoom, page.rotation, dpr).catch(
      (err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (msg.indexOf('cancel') === -1 && msg.indexOf('RenderingCancelled') === -1) {
          setRenderError('Sayfa görüntülenemedi.');
        }
      }
    );

    return () => {
      cancelled = true;
      cancelCanvasRender(canvas);
    };
  }, [page.sourceId, page.sourcePageIndex, page.rotation, zoom, legacyMode, proxy, displayW, displayH]);

  const getNormalizedPoint = (clientX: number, clientY: number): NormalizedPoint => {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1),
      y: clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1),
    };
  };

  const handleStageStart = (clientX: number, clientY: number, isBackground: boolean) => {
    onFocusPage();
    if (activeTool === 'pan') return;

    const pt = getNormalizedPoint(clientX, clientY);

    if (activeTool === 'select') {
      if (isBackground) {
        onSelectAnnotation(null);
        setEditingTextId(null);
        setOpenNoteId(null);
      }
      return;
    }

    if (activeTool === 'draw' || activeTool === 'highlight') {
      setInteraction({ kind: 'stroke', points: [pt] });
      return;
    }

    if (activeTool === 'shape' || activeTool === 'redact') {
      setInteraction({ kind: 'box', start: pt, current: pt });
      return;
    }

    if (activeTool === 'text') {
      const id = createId('txt');
      const newText: TextAnnotation = {
        id,
        pageId: page.id,
        type: 'text',
        x: clamp(pt.x, 0.02, 0.72),
        y: clamp(pt.y, 0.02, 0.9),
        width: 0.26,
        height: 0.06,
        text: 'Yeni metin',
        color: styleSettings.color === '#ffffff' ? '#09090b' : styleSettings.color,
        opacity: 1,
        fontSize: styleSettings.fontSize,
        bold: styleSettings.bold,
        italic: styleSettings.italic,
        bgColor: styleSettings.textBgColor,
        align: styleSettings.textAlign,
        createdAt: Date.now(),
      };
      onAddAnnotation(newText);
      onSelectAnnotation(id);
      setEditingTextId(id);
      return;
    }

    if (activeTool === 'note') {
      const id = createId('note');
      onAddAnnotation({
        id,
        pageId: page.id,
        type: 'note',
        x: clamp(pt.x, 0.04, 0.94),
        y: clamp(pt.y, 0.04, 0.94),
        text: '',
        author: 'Kullanıcı',
        color: '#facc15',
        opacity: 1,
        createdAt: Date.now(),
      });
      onSelectAnnotation(id);
      setOpenNoteId(id);
      return;
    }

    if (activeTool === 'stamp') {
      const id = createId('stamp');
      const stampColor =
        styleSettings.stampPreset === 'ONAYLANDI'
          ? '#16a34a'
          : styleSettings.stampPreset === 'GİZLİ' || styleSettings.stampPreset === 'ACİL'
            ? '#dc2626'
            : styleSettings.stampPreset === 'İNCELENDİ'
              ? '#2563eb'
              : '#52525b';
      onAddAnnotation({
        id,
        pageId: page.id,
        type: 'stamp',
        x: clamp(pt.x - 0.13, 0.02, 0.72),
        y: clamp(pt.y - 0.045, 0.02, 0.89),
        width: 0.26,
        height: 0.09,
        stampText: styleSettings.stampPreset,
        rotation: -12,
        color: stampColor,
        opacity: 0.9,
        createdAt: Date.now(),
      });
      onSelectAnnotation(id);
      return;
    }

    if (activeTool === 'signature') {
      onRequestSignature(page.id, pt.x, pt.y);
      return;
    }

    if (activeTool === 'image') {
      onRequestImage(page.id, pt.x, pt.y);
    }
  };

  const handleMove = (clientX: number, clientY: number) => {
    if (!interaction) return;
    const pt = getNormalizedPoint(clientX, clientY);

    if (interaction.kind === 'stroke') {
      setInteraction({
        kind: 'stroke',
        points: interaction.points.concat([pt]),
      });
    } else if (interaction.kind === 'box') {
      setInteraction({
        kind: 'box',
        start: interaction.start,
        current: pt,
      });
    } else if (interaction.kind === 'drag') {
      const dx = pt.x - interaction.startMouse.x;
      const dy = pt.y - interaction.startMouse.y;
      onUpdateAnnotation(
        interaction.id,
        {
          x: clamp(interaction.origX + dx, 0, 0.96),
          y: clamp(interaction.origY + dy, 0, 0.96),
        } as Partial<Annotation>,
        false
      );
    } else if (interaction.kind === 'resize') {
      const dx = pt.x - interaction.startMouse.x;
      const dy = pt.y - interaction.startMouse.y;
      onUpdateAnnotation(
        interaction.id,
        {
          width: clamp(interaction.origW + dx, 0.04, 1 - interaction.origX),
          height: clamp(interaction.origH + dy, 0.025, 1 - interaction.origY),
        } as Partial<Annotation>,
        false
      );
    }
  };

  const handleEnd = () => {
    if (!interaction) return;

    if (interaction.kind === 'stroke') {
      const minDist = legacyMode ? 0.008 : 0.003;
      const simplified = simplifyStrokePoints(interaction.points, minDist);
      if (simplified.length > 0) {
        const strokeAnn: StrokeAnnotation = {
          id: createId(activeTool === 'highlight' ? 'hl' : 'drw'),
          pageId: page.id,
          type: activeTool === 'highlight' ? 'highlight' : 'draw',
          points: simplified,
          color: activeTool === 'highlight' ? styleSettings.highlightColor : styleSettings.color,
          strokeWidth:
            activeTool === 'highlight' ? styleSettings.highlightWidth : styleSettings.strokeWidth,
          opacity: activeTool === 'highlight' ? 0.45 : styleSettings.opacity,
          createdAt: Date.now(),
        };
        onAddAnnotation(strokeAnn);
      }
    } else if (interaction.kind === 'box') {
      const x = Math.min(interaction.start.x, interaction.current.x);
      const y = Math.min(interaction.start.y, interaction.current.y);
      const w = Math.abs(interaction.current.x - interaction.start.x);
      const h = Math.abs(interaction.current.y - interaction.start.y);
      const finalW = w < 0.02 ? 0.16 : w;
      const finalH = h < 0.015 ? 0.08 : h;

      if (activeTool === 'redact') {
        onAddAnnotation({
          id: createId('red'),
          pageId: page.id,
          type: 'redact',
          x: clamp(x, 0, 1 - finalW),
          y: clamp(y, 0, 1 - finalH),
          width: finalW,
          height: finalH,
          color: '#09090b',
          opacity: 1,
          createdAt: Date.now(),
        });
      } else {
        const shapeAnn: ShapeAnnotation = {
          id: createId('shp'),
          pageId: page.id,
          type: 'shape',
          shapeKind: styleSettings.shapeKind,
          x: clamp(x, 0, 1 - finalW),
          y: clamp(y, 0, 1 - finalH),
          width: finalW,
          height: finalH,
          color: styleSettings.color,
          fillColor: styleSettings.fillColor,
          strokeWidth: styleSettings.strokeWidth,
          opacity: 1,
          createdAt: Date.now(),
        };
        onAddAnnotation(shapeAnn);
        onSelectAnnotation(shapeAnn.id);
      }
    }

    setInteraction(null);
  };

  const cursorClass =
    activeTool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'select'
        ? 'cursor-default'
        : activeTool === 'text'
          ? 'cursor-text'
          : 'cursor-crosshair';

  const filterClass =
    readingFilter === 'sepia'
      ? 'pdf-filter-sepia'
      : readingFilter === 'night'
        ? 'pdf-filter-night'
        : readingFilter === 'contrast'
          ? 'pdf-filter-contrast'
          : 'pdf-filter-none';

  const headerFooterText =
    (headerFooter.prefixText ? headerFooter.prefixText.trim() + ' · ' : '') +
    formatPageNumber(headerFooter.format, pageNumber, totalPages);

  return (
    <div
      ref={stageRef}
      data-testid={'pdf-page-' + pageNumber}
      style={{ width: displayW, height: displayH }}
      className={`relative shrink-0 bg-white pdf-sheet-shadow select-none ${cursorClass} ${
        activeTool === 'draw' || activeTool === 'highlight' || activeTool === 'shape' || activeTool === 'redact'
          ? 'touch-canvas-lock'
          : ''
      } ${isActivePage ? 'ring-1 ring-blue-500/30' : ''}`}
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        const target = e.target as HTMLElement;
        const isBg =
          target === stageRef.current ||
          target === canvasRef.current ||
          target.getAttribute('data-layer') === 'bg';
        handleStageStart(e.clientX, e.clientY, isBg);
      }}
      onMouseMove={(e) => handleMove(e.clientX, e.clientY)}
      onMouseUp={handleEnd}
      onMouseLeave={handleEnd}
      onTouchStart={(e) => {
        if (activeTool === 'pan' || activeTool === 'select') return;
        const touch = e.touches[0];
        if (!touch) return;
        e.preventDefault();
        handleStageStart(touch.clientX, touch.clientY, true);
      }}
      onTouchMove={(e) => {
        if (!interaction) return;
        const touch = e.touches[0];
        if (!touch) return;
        e.preventDefault();
        handleMove(touch.clientX, touch.clientY);
      }}
      onTouchEnd={() => {
        if (interaction) handleEnd();
      }}
    >
      {/* PDF Bitmap Canvas Layer */}
      <canvas
        ref={canvasRef}
        className={`block w-full h-full pointer-events-none ${filterClass}`}
      />

      {renderError && (
        <div className="absolute inset-0 flex items-center justify-center bg-zinc-50 text-sm text-red-600 p-6 text-center">
          {renderError}
        </div>
      )}

      {/* Watermark Live Preview Layer */}
      {watermark.enabled && watermark.text.trim() && (
        <div
          aria-hidden="true"
          className="absolute inset-0 overflow-hidden pointer-events-none flex items-center justify-center"
          style={{ opacity: watermark.opacity }}
        >
          {watermark.tiled ? (
            <div className="w-[140%] h-[140%] grid grid-cols-3 gap-6 place-items-center">
              {Array.from({ length: 12 }).map((_, i) => (
                <span
                  key={i}
                  className="font-display font-bold whitespace-nowrap"
                  style={{
                    color: watermark.color,
                    fontSize: Math.max(12, watermark.fontSize * unitScale * 0.72),
                    transform: 'rotate(' + watermark.angle + 'deg)',
                  }}
                >
                  {watermark.text}
                </span>
              ))}
            </div>
          ) : (
            <span
              className="font-display font-bold whitespace-nowrap"
              style={{
                color: watermark.color,
                fontSize: Math.max(16, watermark.fontSize * unitScale),
                transform: 'rotate(' + watermark.angle + 'deg)',
              }}
            >
              {watermark.text}
            </span>
          )}
        </div>
      )}

      {/* Header / Footer Live Preview Layer */}
      {headerFooter.enabled && (
        <div
          aria-hidden="true"
          className="absolute pointer-events-none font-mono whitespace-nowrap"
          style={{
            color: headerFooter.color,
            fontSize: Math.max(9, headerFooter.fontSize * unitScale),
            top: headerFooter.position.indexOf('top') === 0 ? Math.round(18 * unitScale) : undefined,
            bottom:
              headerFooter.position.indexOf('bottom') === 0 ? Math.round(18 * unitScale) : undefined,
            left:
              headerFooter.position.indexOf('left') !== -1
                ? Math.round(28 * unitScale)
                : headerFooter.position.indexOf('center') !== -1
                  ? '50%'
                  : undefined,
            right:
              headerFooter.position.indexOf('right') !== -1
                ? Math.round(28 * unitScale)
                : undefined,
            transform:
              headerFooter.position.indexOf('center') !== -1 ? 'translateX(-50%)' : undefined,
          }}
        >
          {headerFooterText}
        </div>
      )}

      {/* SVG Layer for Strokes & Shapes */}
      <svg
        data-layer="bg"
        width={displayW}
        height={displayH}
        viewBox={'0 0 ' + displayW + ' ' + displayH}
        className="absolute inset-0 pointer-events-none"
      >
        {annotations.map((ann) => {
          if (ann.type === 'draw' || ann.type === 'highlight') {
            const pathD = pointsToSvgPath(ann.points, displayW, displayH);
            const isSel = selectedId === ann.id;
            return (
              <path
                key={ann.id}
                d={pathD}
                fill="none"
                stroke={ann.color}
                strokeWidth={Math.max(1.5, ann.strokeWidth * unitScale)}
                strokeLinecap={ann.type === 'highlight' ? 'square' : 'round'}
                strokeLinejoin="round"
                opacity={ann.opacity}
                style={{
                  mixBlendMode: ann.type === 'highlight' ? 'multiply' : 'normal',
                  pointerEvents: activeTool === 'select' ? 'stroke' : 'none',
                  cursor: activeTool === 'select' ? 'pointer' : 'default',
                  filter: isSel ? 'drop-shadow(0 0 2px #2563eb)' : undefined,
                }}
                onMouseDown={(e) => {
                  if (activeTool !== 'select') return;
                  e.stopPropagation();
                  onSelectAnnotation(ann.id);
                }}
              />
            );
          }

          if (ann.type === 'shape') {
            const x = ann.x * displayW;
            const y = ann.y * displayH;
            const w = ann.width * displayW;
            const h = ann.height * displayH;
            const sw = Math.max(1.5, ann.strokeWidth * unitScale);
            const fill = ann.fillColor && ann.fillColor !== 'transparent' ? ann.fillColor : 'none';
            if (ann.shapeKind === 'rect') {
              return (
                <rect
                  key={ann.id}
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  fill={fill}
                  stroke={ann.color}
                  strokeWidth={sw}
                />
              );
            }
            if (ann.shapeKind === 'circle') {
              return (
                <ellipse
                  key={ann.id}
                  cx={x + w / 2}
                  cy={y + h / 2}
                  rx={Math.abs(w) / 2}
                  ry={Math.abs(h) / 2}
                  fill={fill}
                  stroke={ann.color}
                  strokeWidth={sw}
                />
              );
            }
            if (ann.shapeKind === 'line') {
              return (
                <line
                  key={ann.id}
                  x1={x}
                  y1={y}
                  x2={x + w}
                  y2={y + h}
                  stroke={ann.color}
                  strokeWidth={sw}
                  strokeLinecap="round"
                />
              );
            }
            if (ann.shapeKind === 'arrow') {
              const ex = x + w;
              const ey = y + h;
              const ang = Math.atan2(ey - y, ex - x);
              const hl = Math.max(10, sw * 4.2);
              const p1x = ex - hl * Math.cos(ang - Math.PI / 6);
              const p1y = ey - hl * Math.sin(ang - Math.PI / 6);
              const p2x = ex - hl * Math.cos(ang + Math.PI / 6);
              const p2y = ey - hl * Math.sin(ang + Math.PI / 6);
              return (
                <path
                  key={ann.id}
                  d={`M ${x} ${y} L ${ex} ${ey} M ${ex} ${ey} L ${p1x} ${p1y} M ${ex} ${ey} L ${p2x} ${p2y}`}
                  fill="none"
                  stroke={ann.color}
                  strokeWidth={sw}
                  strokeLinecap="round"
                />
              );
            }
            if (ann.shapeKind === 'check') {
              return (
                <path
                  key={ann.id}
                  d={`M ${x + w * 0.12} ${y + h * 0.55} L ${x + w * 0.42} ${y + h * 0.85} L ${x + w * 0.9} ${y + h * 0.18}`}
                  fill="none"
                  stroke={ann.color}
                  strokeWidth={sw}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            }
            if (ann.shapeKind === 'cross') {
              return (
                <path
                  key={ann.id}
                  d={`M ${x + w * 0.15} ${y + h * 0.15} L ${x + w * 0.85} ${y + h * 0.85} M ${x + w * 0.85} ${y + h * 0.15} L ${x + w * 0.15} ${y + h * 0.85}`}
                  fill="none"
                  stroke={ann.color}
                  strokeWidth={sw}
                  strokeLinecap="round"
                />
              );
            }
          }
          return null;
        })}

        {/* Active in-progress stroke */}
        {interaction?.kind === 'stroke' && (
          <path
            d={pointsToSvgPath(interaction.points, displayW, displayH)}
            fill="none"
            stroke={activeTool === 'highlight' ? styleSettings.highlightColor : styleSettings.color}
            strokeWidth={
              (activeTool === 'highlight' ? styleSettings.highlightWidth : styleSettings.strokeWidth) *
              unitScale
            }
            strokeLinecap={activeTool === 'highlight' ? 'square' : 'round'}
            strokeLinejoin="round"
            opacity={activeTool === 'highlight' ? 0.45 : styleSettings.opacity}
            style={{ mixBlendMode: activeTool === 'highlight' ? 'multiply' : 'normal' }}
          />
        )}

        {/* Active in-progress box */}
        {interaction?.kind === 'box' && (
          <rect
            x={Math.min(interaction.start.x, interaction.current.x) * displayW}
            y={Math.min(interaction.start.y, interaction.current.y) * displayH}
            width={Math.abs(interaction.current.x - interaction.start.x) * displayW}
            height={Math.abs(interaction.current.y - interaction.start.y) * displayH}
            fill={activeTool === 'redact' ? 'rgba(9,9,11,0.85)' : 'rgba(37,99,235,0.08)'}
            stroke={activeTool === 'redact' ? '#09090b' : styleSettings.color}
            strokeWidth={1.5}
            strokeDasharray={activeTool === 'redact' ? undefined : '5 4'}
          />
        )}
      </svg>

      {/* Interactive HTML Overlay Layer for Box Objects */}
      <div data-layer="bg" className="absolute inset-0 pointer-events-none">
        {annotations.map((ann) => {
          const isSelected = selectedId === ann.id;
          const canInteract = activeTool === 'select';

          const startDrag = (e: React.MouseEvent, origX: number, origY: number) => {
            if (!canInteract) return;
            e.stopPropagation();
            onSelectAnnotation(ann.id);
            const pt = getNormalizedPoint(e.clientX, e.clientY);
            setInteraction({ kind: 'drag', id: ann.id, startMouse: pt, origX, origY });
          };

          const startResize = (
            e: React.MouseEvent,
            origX: number,
            origY: number,
            origW: number,
            origH: number
          ) => {
            e.stopPropagation();
            const pt = getNormalizedPoint(e.clientX, e.clientY);
            setInteraction({
              kind: 'resize',
              id: ann.id,
              startMouse: pt,
              origX,
              origY,
              origW,
              origH,
            });
          };

          if (ann.type === 'shape') {
            return (
              <div
                key={ann.id + '_hit'}
                style={{
                  left: ann.x * 100 + '%',
                  top: ann.y * 100 + '%',
                  width: ann.width * 100 + '%',
                  height: ann.height * 100 + '%',
                  pointerEvents: canInteract ? 'auto' : 'none',
                }}
                onMouseDown={(e) => startDrag(e, ann.x, ann.y)}
                className={`absolute ${isSelected ? 'ring-1 ring-blue-500 border border-dashed border-blue-500' : ''}`}
              >
                {isSelected && canInteract && (
                  <button
                    type="button"
                    aria-label="Boyutlandır"
                    onMouseDown={(e) => startResize(e, ann.x, ann.y, ann.width, ann.height)}
                    className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white cursor-se-resize"
                  />
                )}
              </div>
            );
          }

          if (ann.type === 'text') {
            const isEditing = editingTextId === ann.id;
            return (
              <div
                key={ann.id}
                style={{
                  left: ann.x * 100 + '%',
                  top: ann.y * 100 + '%',
                  width: ann.width * 100 + '%',
                  minHeight: ann.height * 100 + '%',
                  backgroundColor: ann.bgColor,
                  pointerEvents: canInteract || isEditing ? 'auto' : 'none',
                }}
                onMouseDown={(e) => {
                  if (isEditing) {
                    e.stopPropagation();
                    return;
                  }
                  startDrag(e, ann.x, ann.y);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onSelectAnnotation(ann.id);
                  setEditingTextId(ann.id);
                }}
                className={`absolute rounded-sm ${
                  isSelected
                    ? 'ring-2 ring-blue-500'
                    : canInteract
                      ? 'hover:ring-1 hover:ring-blue-400/70'
                      : ''
                }`}
              >
                {isEditing ? (
                  <textarea
                    autoFocus
                    aria-label="Metin içeriğini düzenle"
                    value={ann.text}
                    onChange={(e) =>
                      onUpdateAnnotation(ann.id, { text: e.target.value } as Partial<Annotation>, false)
                    }
                    onBlur={() => setEditingTextId(null)}
                    style={{
                      color: ann.color,
                      fontSize: Math.max(10, ann.fontSize * unitScale),
                      fontWeight: ann.bold ? 700 : 500,
                      fontStyle: ann.italic ? 'italic' : 'normal',
                      textAlign: ann.align,
                      lineHeight: 1.32,
                    }}
                    className="w-full h-full min-h-[38px] p-1.5 bg-white/90 text-zinc-900 focus:outline-none resize-none rounded-sm"
                  />
                ) : (
                  <div
                    style={{
                      color: ann.color,
                      fontSize: Math.max(9, ann.fontSize * unitScale),
                      fontWeight: ann.bold ? 700 : 500,
                      fontStyle: ann.italic ? 'italic' : 'normal',
                      textAlign: ann.align,
                      lineHeight: 1.32,
                    }}
                    className="p-1.5 whitespace-pre-wrap break-words cursor-move"
                  >
                    {ann.text || 'Metin ekle...'}
                  </div>
                )}

                {isSelected && canInteract && (
                  <button
                    type="button"
                    aria-label="Metin kutusunu boyutlandır"
                    onMouseDown={(e) => startResize(e, ann.x, ann.y, ann.width, ann.height)}
                    className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white cursor-se-resize"
                  />
                )}
              </div>
            );
          }

          if (ann.type === 'redact') {
            return (
              <div
                key={ann.id}
                style={{
                  left: ann.x * 100 + '%',
                  top: ann.y * 100 + '%',
                  width: ann.width * 100 + '%',
                  height: ann.height * 100 + '%',
                  pointerEvents: canInteract ? 'auto' : 'none',
                }}
                onMouseDown={(e) => startDrag(e, ann.x, ann.y)}
                title="Sansürlü alan (Düzleştirilmiş PDF ile kalıcı olarak silinir)"
                className={`absolute bg-zinc-950 ${
                  isSelected ? 'ring-2 ring-red-500' : ''
                }`}
              >
                {isSelected && canInteract && (
                  <button
                    type="button"
                    aria-label="Sansür alanını boyutlandır"
                    onMouseDown={(e) => startResize(e, ann.x, ann.y, ann.width, ann.height)}
                    className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-full bg-red-600 border-2 border-white cursor-se-resize"
                  />
                )}
              </div>
            );
          }

          if (ann.type === 'image' || ann.type === 'signature') {
            return (
              <div
                key={ann.id}
                style={{
                  left: ann.x * 100 + '%',
                  top: ann.y * 100 + '%',
                  width: ann.width * 100 + '%',
                  height: ann.height * 100 + '%',
                  pointerEvents: canInteract ? 'auto' : 'none',
                }}
                onMouseDown={(e) => startDrag(e, ann.x, ann.y)}
                className={`absolute ${
                  isSelected
                    ? 'ring-2 ring-blue-500'
                    : canInteract
                      ? 'hover:ring-1 hover:ring-blue-400/60'
                      : ''
                }`}
              >
                <img
                  src={ann.dataUrl}
                  alt={ann.label || (ann.type === 'signature' ? 'İmza' : 'Eklenen görsel')}
                  draggable={false}
                  className="w-full h-full object-contain pointer-events-none"
                />
                {isSelected && canInteract && (
                  <button
                    type="button"
                    aria-label="Görseli boyutlandır"
                    onMouseDown={(e) => startResize(e, ann.x, ann.y, ann.width, ann.height)}
                    className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white cursor-se-resize"
                  />
                )}
              </div>
            );
          }

          if (ann.type === 'stamp') {
            return (
              <div
                key={ann.id}
                style={{
                  left: ann.x * 100 + '%',
                  top: ann.y * 100 + '%',
                  width: ann.width * 100 + '%',
                  height: ann.height * 100 + '%',
                  transform: 'rotate(' + ann.rotation + 'deg)',
                  color: ann.color,
                  borderColor: ann.color,
                  opacity: ann.opacity,
                  pointerEvents: canInteract ? 'auto' : 'none',
                }}
                onMouseDown={(e) => startDrag(e, ann.x, ann.y)}
                className={`absolute rounded-md border-[3px] flex items-center justify-center p-1 font-display font-extrabold tracking-wider cursor-move ${
                  isSelected ? 'ring-2 ring-blue-500 ring-offset-2' : ''
                }`}
              >
                <div
                  style={{ borderColor: ann.color }}
                  className="w-full h-full rounded-sm border flex items-center justify-center"
                >
                  <span style={{ fontSize: Math.max(9, displayH * ann.height * 0.34) }}>
                    {ann.stampText}
                  </span>
                </div>
                {isSelected && canInteract && (
                  <button
                    type="button"
                    aria-label="Damgayı boyutlandır"
                    onMouseDown={(e) => startResize(e, ann.x, ann.y, ann.width, ann.height)}
                    className="absolute -right-2 -bottom-2 w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white cursor-se-resize"
                  />
                )}
              </div>
            );
          }

          if (ann.type === 'note') {
            const isOpen = openNoteId === ann.id;
            return (
              <div
                key={ann.id}
                style={{
                  left: ann.x * 100 + '%',
                  top: ann.y * 100 + '%',
                  pointerEvents: 'auto',
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-10"
              >
                <button
                  type="button"
                  aria-label="Yapışkan notu aç"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectAnnotation(ann.id);
                    setOpenNoteId(isOpen ? null : ann.id);
                  }}
                  style={{ backgroundColor: ann.color }}
                  className="w-7 h-7 rounded-md border border-black/20 text-zinc-900 flex items-center justify-center shadow-sm hover:scale-105 transition-transform"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                </button>
                {isOpen && (
                  <div
                    onMouseDown={(e) => e.stopPropagation()}
                    className="mt-1.5 w-56 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl p-2.5 z-30"
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                        Not (Sayfa {pageNumber})
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Notu sil"
                          onClick={() => {
                            onDeleteAnnotation(ann.id);
                            setOpenNoteId(null);
                          }}
                          className="p-1 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label="Not penceresini kapat"
                          onClick={() => setOpenNoteId(null)}
                          className="p-1 rounded text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      autoFocus
                      rows={3}
                      value={ann.text}
                      placeholder="Notunuzu yazın..."
                      onChange={(e) =>
                        onUpdateAnnotation(ann.id, { text: e.target.value } as Partial<Annotation>, false)
                      }
                      className="w-full text-xs p-2 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none"
                    />
                  </div>
                )}
              </div>
            );
          }

          return null;
        })}
      </div>
    </div>
  );
};
