import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument, degrees, rgb } from 'pdf-lib';
import type {
  Annotation,
  DocumentMeta,
  HeaderFooterConfig,
  PageDescriptor,
  PdfSourceEntry,
  WatermarkConfig,
} from '../types/pdf';
import { formatPageNumber, normalizeAngle } from './pdfLogic';

// Use ES2015-transpiled local worker so rendering works offline and on older WebViews
pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.es2015.mjs';

export type PdfJsProxy = pdfjsLib.PDFDocumentProxy;

/**
 * Loads a pdf.js document proxy from a Uint8Array copy so the worker never detaches
 * the caller's master buffer needed later by pdf-lib for exports.
 */
export async function loadPdfProxy(bytes: Uint8Array): Promise<PdfJsProxy> {
  const safeCopy = bytes.slice();
  const loadingTask = pdfjsLib.getDocument({
    data: safeCopy,
    cMapPacked: true,
  });
  return loadingTask.promise;
}

/**
 * Reads page dimensions (in PDF points at rotation 0) and initial rotations.
 */
export async function inspectPdfPages(proxy: PdfJsProxy): Promise<
  Array<{ widthPt: number; heightPt: number; rotation: 0 | 90 | 180 | 270 }>
> {
  const results: Array<{ widthPt: number; heightPt: number; rotation: 0 | 90 | 180 | 270 }> = [];
  for (let i = 1; i <= proxy.numPages; i += 1) {
    const page = await proxy.getPage(i);
    const vp = page.getViewport({ scale: 1, rotation: 0 });
    results.push({
      widthPt: vp.width,
      heightPt: vp.height,
      rotation: normalizeAngle(page.rotate || 0),
    });
  }
  return results;
}

/**
 * Extracts readable text from a single page using pdf.js textContent API.
 */
export async function extractPageText(proxy: PdfJsProxy, pageIndexZeroBased: number): Promise<string> {
  try {
    const page = await proxy.getPage(pageIndexZeroBased + 1);
    const content = await page.getTextContent();
    const parts: string[] = [];
    for (let i = 0; i < content.items.length; i += 1) {
      const item = content.items[i] as { str?: string; hasEOL?: boolean };
      if (item && typeof item.str === 'string') {
        parts.push(item.str);
        if (item.hasEOL) parts.push('\n');
        else parts.push(' ');
      }
    }
    return parts.join('').replace(/[ \t]+/g, ' ').trim();
  } catch {
    return '';
  }
}

const activeCanvasTasks = new WeakMap<HTMLCanvasElement, { cancel: () => void; promise: Promise<unknown> }>();

/**
 * Renders a single PDF page onto a target HTMLCanvasElement using pdfjs-dist v6 API.
 * Strictly cancels any in-flight render task targeting the same canvas and saves/restores
 * the 2D transform matrix so pages can never render upside-down or corrupted.
 */
export async function renderPageToCanvas(
  proxy: PdfJsProxy,
  sourcePageIndex: number,
  canvas: HTMLCanvasElement,
  scale: number,
  rotation: 0 | 90 | 180 | 270,
  dpr: number
): Promise<{ cssWidth: number; cssHeight: number }> {
  const prevTask = activeCanvasTasks.get(canvas);
  if (prevTask) {
    try {
      prevTask.cancel();
    } catch {
      // ignore cancel errors
    }
    try {
      await prevTask.promise;
    } catch {
      // expected RenderingCancelledException
    }
  }

  const page = await proxy.getPage(sourcePageIndex + 1);
  const cssViewport = page.getViewport({ scale, rotation });
  const renderViewport = page.getViewport({ scale: scale * dpr, rotation });

  const targetW = Math.max(1, Math.round(renderViewport.width));
  const targetH = Math.max(1, Math.round(renderViewport.height));

  canvas.width = targetW;
  canvas.height = targetH;
  canvas.style.width = Math.round(cssViewport.width) + 'px';
  canvas.style.height = Math.round(cssViewport.height) + 'px';

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.save();
  }

  const renderTask = page.render({
    canvas,
    viewport: renderViewport,
  });

  activeCanvasTasks.set(canvas, renderTask);

  try {
    await renderTask.promise;
  } finally {
    if (ctx) {
      try {
        ctx.restore();
      } catch {
        // ignore
      }
    }
    if (activeCanvasTasks.get(canvas) === renderTask) {
      activeCanvasTasks.delete(canvas);
    }
  }

  return {
    cssWidth: Math.round(cssViewport.width),
    cssHeight: Math.round(cssViewport.height),
  };
}

export function cancelCanvasRender(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const task = activeCanvasTasks.get(canvas);
  if (task) {
    try {
      task.cancel();
    } catch {
      // ignore
    }
    activeCanvasTasks.delete(canvas);
  }
}

/**
 * Helper to load an HTMLImageElement from a data URL safely.
 */
function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (let p = 0; p < paragraphs.length; p += 1) {
    const words = paragraphs[p].split(' ');
    let current = '';
    for (let w = 0; w < words.length; w += 1) {
      const candidate = current ? current + ' ' + words[w] : words[w];
      if (ctx.measureText(candidate).width > maxWidth && current) {
        lines.push(current);
        current = words[w];
      } else {
        current = candidate;
      }
    }
    lines.push(current);
  }
  return lines;
}

/**
 * Draws annotations, watermark, and header/footer onto a 2D canvas context so
 * exported PDFs, flattened redactions, and PNG snapshots match the live editor 1:1
 * (including full Turkish Unicode glyph fidelity: ğ, ş, ı, İ, ç, ö, ü).
 */
export async function drawOverlayOnContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  annotations: Annotation[],
  pageNumber: number,
  totalPages: number,
  watermark: WatermarkConfig,
  headerFooter: HeaderFooterConfig
): Promise<void> {
  const unitScale = width / 600;

  // Watermark layer
  if (watermark.enabled && watermark.text.trim()) {
    ctx.save();
    ctx.globalAlpha = watermark.opacity;
    ctx.fillStyle = watermark.color;
    const fontPx = Math.max(12, watermark.fontSize * unitScale);
    ctx.font = '700 ' + fontPx + 'px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const rad = (watermark.angle * Math.PI) / 180;

    if (watermark.tiled) {
      const stepX = Math.max(fontPx * 4.2, width * 0.42);
      const stepY = Math.max(fontPx * 2.8, height * 0.24);
      for (let y = -height * 0.2; y <= height * 1.2; y += stepY) {
        for (let x = -width * 0.2; x <= width * 1.2; x += stepX) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(rad);
          ctx.fillText(watermark.text, 0, 0);
          ctx.restore();
        }
      }
    } else {
      ctx.translate(width / 2, height / 2);
      ctx.rotate(rad);
      ctx.fillText(watermark.text, 0, 0);
    }
    ctx.restore();
  }

  // Annotations
  for (let i = 0; i < annotations.length; i += 1) {
    const ann = annotations[i];
    ctx.save();
    ctx.globalAlpha = ann.opacity;

    if (ann.type === 'draw' || ann.type === 'highlight') {
      if (ann.points.length > 0) {
        ctx.strokeStyle = ann.color;
        ctx.lineWidth = Math.max(1, ann.strokeWidth * unitScale);
        ctx.lineCap = ann.type === 'highlight' ? 'square' : 'round';
        ctx.lineJoin = 'round';
        if (ann.type === 'highlight') {
          ctx.globalCompositeOperation = 'multiply';
        }
        ctx.beginPath();
        ctx.moveTo(ann.points[0].x * width, ann.points[0].y * height);
        for (let j = 1; j < ann.points.length; j += 1) {
          ctx.lineTo(ann.points[j].x * width, ann.points[j].y * height);
        }
        if (ann.points.length === 1) {
          ctx.lineTo(ann.points[0].x * width + 0.1, ann.points[0].y * height + 0.1);
        }
        ctx.stroke();
      }
    } else if (ann.type === 'shape') {
      const x = ann.x * width;
      const y = ann.y * height;
      const w = ann.width * width;
      const h = ann.height * height;
      const sw = Math.max(1.5, ann.strokeWidth * unitScale);
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = sw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (ann.shapeKind === 'rect') {
        if (ann.fillColor && ann.fillColor !== 'transparent') {
          ctx.fillStyle = ann.fillColor;
          ctx.fillRect(x, y, w, h);
        }
        ctx.strokeRect(x, y, w, h);
      } else if (ann.shapeKind === 'circle') {
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h / 2, Math.abs(w) / 2, Math.abs(h) / 2, 0, 0, Math.PI * 2);
        if (ann.fillColor && ann.fillColor !== 'transparent') {
          ctx.fillStyle = ann.fillColor;
          ctx.fill();
        }
        ctx.stroke();
      } else if (ann.shapeKind === 'line') {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w, y + h);
        ctx.stroke();
      } else if (ann.shapeKind === 'arrow') {
        const endX = x + w;
        const endY = y + h;
        const angle = Math.atan2(endY - y, endX - x);
        const headLen = Math.max(10, sw * 4.2);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(endX, endY);
        ctx.moveTo(endX, endY);
        ctx.lineTo(endX - headLen * Math.cos(angle - Math.PI / 6), endY - headLen * Math.sin(angle - Math.PI / 6));
        ctx.moveTo(endX, endY);
        ctx.lineTo(endX - headLen * Math.cos(angle + Math.PI / 6), endY - headLen * Math.sin(angle + Math.PI / 6));
        ctx.stroke();
      } else if (ann.shapeKind === 'check') {
        ctx.beginPath();
        ctx.moveTo(x + w * 0.12, y + h * 0.55);
        ctx.lineTo(x + w * 0.42, y + h * 0.85);
        ctx.lineTo(x + w * 0.9, y + h * 0.18);
        ctx.stroke();
      } else if (ann.shapeKind === 'cross') {
        ctx.beginPath();
        ctx.moveTo(x + w * 0.15, y + h * 0.15);
        ctx.lineTo(x + w * 0.85, y + h * 0.85);
        ctx.moveTo(x + w * 0.85, y + h * 0.15);
        ctx.lineTo(x + w * 0.15, y + h * 0.85);
        ctx.stroke();
      }
    } else if (ann.type === 'text') {
      const x = ann.x * width;
      const y = ann.y * height;
      const w = Math.max(40, ann.width * width);
      const fontPx = Math.max(8, ann.fontSize * unitScale);
      const lineHeight = fontPx * 1.32;
      const pad = 6 * unitScale;

      ctx.font =
        (ann.italic ? 'italic ' : '') +
        (ann.bold ? '700 ' : '500 ') +
        fontPx +
        'px "DM Sans", "Plus Jakarta Sans", Arial, sans-serif';
      const lines = wrapCanvasText(ctx, ann.text || '', Math.max(20, w - pad * 2));
      const boxH = Math.max(ann.height * height, lines.length * lineHeight + pad * 2);

      if (ann.bgColor && ann.bgColor !== 'transparent') {
        ctx.fillStyle = ann.bgColor;
        ctx.fillRect(x, y, w, boxH);
      }
      ctx.fillStyle = ann.color;
      ctx.textBaseline = 'top';
      ctx.textAlign = ann.align;

      let textX = x + pad;
      if (ann.align === 'center') textX = x + w / 2;
      if (ann.align === 'right') textX = x + w - pad;

      for (let l = 0; l < lines.length; l += 1) {
        ctx.fillText(lines[l], textX, y + pad + l * lineHeight);
      }
    } else if (ann.type === 'redact') {
      const x = ann.x * width;
      const y = ann.y * height;
      const w = ann.width * width;
      const h = ann.height * height;
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#09090b';
      ctx.fillRect(x, y, w, h);
    } else if (ann.type === 'image' || ann.type === 'signature') {
      const img = await loadImageElement(ann.dataUrl);
      if (img) {
        ctx.drawImage(img, ann.x * width, ann.y * height, ann.width * width, ann.height * height);
      }
    } else if (ann.type === 'stamp') {
      const x = ann.x * width;
      const y = ann.y * height;
      const w = ann.width * width;
      const h = ann.height * height;
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate((ann.rotation * Math.PI) / 180);
      ctx.strokeStyle = ann.color;
      ctx.fillStyle = ann.color;
      ctx.lineWidth = Math.max(2, 3 * unitScale);
      const r = 6 * unitScale;
      ctx.beginPath();
      ctx.moveTo(-w / 2 + r, -h / 2);
      ctx.lineTo(w / 2 - r, -h / 2);
      ctx.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
      ctx.lineTo(w / 2, h / 2 - r);
      ctx.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
      ctx.lineTo(-w / 2 + r, h / 2);
      ctx.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
      ctx.lineTo(-w / 2, -h / 2 + r);
      ctx.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
      ctx.closePath();
      ctx.stroke();

      ctx.lineWidth = Math.max(1, 1.2 * unitScale);
      const inset = 4 * unitScale;
      ctx.strokeRect(-w / 2 + inset, -h / 2 + inset, w - inset * 2, h - inset * 2);

      const fs = Math.max(10, Math.min(h * 0.42, w * 0.16));
      ctx.font = '800 ' + fs + 'px "Plus Jakarta Sans", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ann.stampText, 0, 0);
    } else if (ann.type === 'note') {
      const cx = ann.x * width;
      const cy = ann.y * height;
      const size = Math.max(18, 22 * unitScale);
      ctx.fillStyle = ann.color;
      ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - size / 2, cy - size / 2, size, size);
    }

    ctx.restore();
  }

  // Header / Footer / Page Numbers
  if (headerFooter.enabled) {
    const label =
      (headerFooter.prefixText ? headerFooter.prefixText.trim() + '  ·  ' : '') +
      formatPageNumber(headerFooter.format, pageNumber, totalPages);
    ctx.save();
    ctx.fillStyle = headerFooter.color;
    const fs = Math.max(9, headerFooter.fontSize * unitScale);
    ctx.font = '500 ' + fs + 'px "JetBrains Mono", "DM Sans", Arial, sans-serif';
    const marginX = 28 * unitScale;
    const marginY = 20 * unitScale;
    const isTop = headerFooter.position.indexOf('top') === 0;
    ctx.textBaseline = isTop ? 'top' : 'bottom';
    let x = width / 2;
    ctx.textAlign = 'center';
    if (headerFooter.position.indexOf('left') !== -1) {
      x = marginX;
      ctx.textAlign = 'left';
    } else if (headerFooter.position.indexOf('right') !== -1) {
      x = width - marginX;
      ctx.textAlign = 'right';
    }
    const y = isTop ? marginY : height - marginY;
    ctx.fillText(label, x, y);
    ctx.restore();
  }
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('PNG oluşturulamadı.'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.onerror = () => reject(new Error('PNG okunamadı.'));
      reader.readAsArrayBuffer(blob);
    }, 'image/png');
  });
}

function canvasToJpegBytes(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('JPEG oluşturulamadı.'));
          return;
        }
        const reader = new FileReader();
        reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
        reader.onerror = () => reject(new Error('JPEG okunamadı.'));
        reader.readAsArrayBuffer(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

export interface ExportOptions {
  pages: PageDescriptor[];
  sources: Record<string, PdfSourceEntry>;
  proxies: Record<string, PdfJsProxy>;
  annotations: Annotation[];
  meta: DocumentMeta;
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  flatten: boolean;
  dpiScale: number; // 1.0 | 1.5 | 2.0
  pageIndices?: number[]; // Optional subset for Split / Extract
}

/**
 * Exports a real PDF document incorporating page order, rotations, merged sources,
 * blank pages, Turkish-safe overlays, watermark, header/footer, metadata, and
 * optional permanent pixel-flattening for secure redaction.
 */
export async function exportPdfBytes(options: ExportOptions): Promise<Uint8Array> {
  const {
    pages,
    sources,
    proxies,
    annotations,
    meta,
    watermark,
    headerFooter,
    flatten,
    dpiScale,
    pageIndices,
  } = options;

  const targetIndices =
    pageIndices && pageIndices.length > 0 ? pageIndices : pages.map((_, idx) => idx);

  const outPdf = await PDFDocument.create();
  if (meta.title) outPdf.setTitle(meta.title);
  if (meta.author) outPdf.setAuthor(meta.author);
  if (meta.subject) outPdf.setSubject(meta.subject);
  if (meta.keywords) {
    outPdf.setKeywords(
      meta.keywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
    );
  }
  outPdf.setProducer('Folyo PDF Stüdyo');
  outPdf.setCreator('Folyo');

  // Cache loaded pdf-lib documents per sourceId
  const srcPdfCache: Record<string, PDFDocument> = {};

  for (let i = 0; i < targetIndices.length; i += 1) {
    const desc = pages[targetIndices[i]];
    if (!desc) continue;

    const pageAnns = annotations.filter((a) => a.pageId === desc.id);
    const hasOverlay =
      pageAnns.length > 0 || (watermark.enabled && watermark.text.trim()) || headerFooter.enabled;
    const isRotatedSideways = desc.rotation === 90 || desc.rotation === 270;
    const displayW = isRotatedSideways ? desc.heightPt : desc.widthPt;
    const displayH = isRotatedSideways ? desc.widthPt : desc.heightPt;

    if (flatten) {
      const workCanvas = document.createElement('canvas');
      const targetScale = Math.max(1, Math.min(2.2, dpiScale));

      if (desc.sourceId === 'blank') {
        workCanvas.width = Math.round(displayW * targetScale);
        workCanvas.height = Math.round(displayH * targetScale);
        const wCtx = workCanvas.getContext('2d')!;
        wCtx.fillStyle = '#ffffff';
        wCtx.fillRect(0, 0, workCanvas.width, workCanvas.height);
      } else {
        const proxy = proxies[desc.sourceId];
        if (!proxy) {
          workCanvas.width = Math.round(displayW * targetScale);
          workCanvas.height = Math.round(displayH * targetScale);
        } else {
          await renderPageToCanvas(
            proxy,
            desc.sourcePageIndex,
            workCanvas,
            targetScale,
            desc.rotation,
            1
          );
        }
      }

      if (hasOverlay) {
        const oCtx = workCanvas.getContext('2d')!;
        await drawOverlayOnContext(
          oCtx,
          workCanvas.width,
          workCanvas.height,
          pageAnns,
          i + 1,
          targetIndices.length,
          watermark,
          headerFooter
        );
      }

      const jpgBytes = await canvasToJpegBytes(workCanvas, dpiScale <= 1 ? 0.8 : 0.9);
      const embeddedJpg = await outPdf.embedJpg(jpgBytes);
      const newPage = outPdf.addPage([displayW, displayH]);
      newPage.drawImage(embeddedJpg, { x: 0, y: 0, width: displayW, height: displayH });
    } else {
      let targetPage;
      if (desc.sourceId === 'blank') {
        targetPage = outPdf.addPage([displayW, displayH]);
        targetPage.drawRectangle({
          x: 0,
          y: 0,
          width: displayW,
          height: displayH,
          color: rgb(1, 1, 1),
        });
      } else {
        const srcEntry = sources[desc.sourceId];
        if (!srcEntry) continue;
        if (!srcPdfCache[desc.sourceId]) {
          srcPdfCache[desc.sourceId] = await PDFDocument.load(srcEntry.bytes, {
            ignoreEncryption: true,
          });
        }
        const srcDoc = srcPdfCache[desc.sourceId];
        const [copied] = await outPdf.copyPages(srcDoc, [desc.sourcePageIndex]);
        copied.setRotation(degrees(desc.rotation));
        targetPage = outPdf.addPage(copied);
      }

      if (hasOverlay) {
        const overlayScale = Math.max(1.25, Math.min(2, dpiScale));
        const overlayCanvas = document.createElement('canvas');
        overlayCanvas.width = Math.round(displayW * overlayScale);
        overlayCanvas.height = Math.round(displayH * overlayScale);
        const oCtx = overlayCanvas.getContext('2d')!;
        await drawOverlayOnContext(
          oCtx,
          overlayCanvas.width,
          overlayCanvas.height,
          pageAnns,
          i + 1,
          targetIndices.length,
          watermark,
          headerFooter
        );
        const pngBytes = await canvasToPngBytes(overlayCanvas);
        const embeddedPng = await outPdf.embedPng(pngBytes);

        // Place PNG aligned to visible orientation even if source page is rotated
        const rot = desc.sourceId === 'blank' ? 0 : desc.rotation;
        if (rot === 0) {
          targetPage.drawImage(embeddedPng, {
            x: 0,
            y: 0,
            width: targetPage.getWidth(),
            height: targetPage.getHeight(),
          });
        } else if (rot === 90) {
          targetPage.drawImage(embeddedPng, {
            x: targetPage.getWidth(),
            y: 0,
            width: targetPage.getHeight(),
            height: targetPage.getWidth(),
            rotate: degrees(90),
          });
        } else if (rot === 180) {
          targetPage.drawImage(embeddedPng, {
            x: targetPage.getWidth(),
            y: targetPage.getHeight(),
            width: targetPage.getWidth(),
            height: targetPage.getHeight(),
            rotate: degrees(180),
          });
        } else if (rot === 270) {
          targetPage.drawImage(embeddedPng, {
            x: 0,
            y: targetPage.getHeight(),
            width: targetPage.getHeight(),
            height: targetPage.getWidth(),
            rotate: degrees(270),
          });
        }
      }
    }
  }

  return outPdf.save();
}

/**
 * Exports a single page (with annotations/watermark/header-footer) to a crisp PNG Blob.
 */
export async function exportPageAsPngBlob(
  desc: PageDescriptor,
  proxy: PdfJsProxy | undefined,
  annotations: Annotation[],
  pageNumber: number,
  totalPages: number,
  watermark: WatermarkConfig,
  headerFooter: HeaderFooterConfig,
  scale = 2
): Promise<Blob> {
  const isRotated = desc.rotation === 90 || desc.rotation === 270;
  const displayW = isRotated ? desc.heightPt : desc.widthPt;
  const displayH = isRotated ? desc.widthPt : desc.heightPt;
  const canvas = document.createElement('canvas');

  if (desc.sourceId === 'blank' || !proxy) {
    canvas.width = Math.round(displayW * scale);
    canvas.height = Math.round(displayH * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    await renderPageToCanvas(proxy, desc.sourcePageIndex, canvas, scale, desc.rotation, 1);
  }

  const ctx = canvas.getContext('2d')!;
  await drawOverlayOnContext(
    ctx,
    canvas.width,
    canvas.height,
    annotations,
    pageNumber,
    totalPages,
    watermark,
    headerFooter
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Görsel dışa aktarılamadı.'));
    }, 'image/png');
  });
}

/**
 * Triggers a browser file download safely with graceful fallback for older Android 4.4.4 WebViews.
 */
export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 4000);
  } catch {
    // Fallback opens in current frame only if download attribute is completely unsupported
    try {
      window.location.href = url;
    } catch {
      // ignore
    }
  }
}

export async function createBlankPdfBytes(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4
  page.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(1, 1, 1) });
  return doc.save();
}
