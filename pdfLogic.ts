import type {
  DocumentSnapshot,
  NormalizedPoint,
  PageNumberFormat,
  SearchMatch,
  DocumentStats,
} from '../types/pdf';

let idCounter = 0;

/**
 * Generates a compact unique ID without relying on crypto.randomUUID(),
 * which is unavailable in Android 4.4.4 / Chromium 33 and older WebViews.
 */
export function createId(prefix = 'id'): string {
  idCounter += 1;
  var rand = Math.floor(Math.random() * 1000000).toString(36);
  var time = Date.now().toString(36);
  return prefix + '_' + time + '_' + idCounter.toString(36) + '_' + rand;
}

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function normalizeAngle(deg: number): 0 | 90 | 180 | 270 {
  var normalized = ((deg % 360) + 360) % 360;
  var snapped = Math.round(normalized / 90) * 90;
  if (snapped === 360) return 0;
  if (snapped === 90 || snapped === 180 || snapped === 270) return snapped;
  return 0;
}

export function rotateRight(current: 0 | 90 | 180 | 270): 0 | 90 | 180 | 270 {
  return normalizeAngle(current + 90);
}

export function rotateLeft(current: 0 | 90 | 180 | 270): 0 | 90 | 180 | 270 {
  return normalizeAngle(current - 90);
}

/**
 * Detects Android 4.4.4 (KitKat), legacy Android WebViews, old Chromium (< 60),
 * or low-memory devices (<= 2 GB RAM) to enable lightweight rendering defaults.
 */
export function detectLegacyAndroid(userAgent?: string, deviceMemory?: number): boolean {
  var ua = typeof userAgent === 'string' ? userAgent : '';
  if (/Android\s*4\.[0-4]/i.test(ua)) return true;
  if (/Android\s*5\./i.test(ua)) return true;
  var match = ua.match(/Chrome\/(\d+)/i);
  if (match && parseInt(match[1], 10) < 61) return true;
  if (typeof deviceMemory === 'number' && deviceMemory > 0 && deviceMemory <= 2) return true;
  return false;
}

/**
 * Returns true when an older Android 4.4.4 tablet/phone or pre-module browser
 * should immediately boot the zero-dependency ES5 Tablet edition.
 */
export function shouldUseKitKatTabletEdition(
  userAgent?: string,
  search?: string,
  supportsEsModules = true
): boolean {
  var q = typeof search === 'string' ? search : '';
  if (q.indexOf('tablet=1') !== -1 || q.indexOf('kitkat=1') !== -1) return true;
  if (q.indexOf('modern=1') !== -1) return false;
  if (!supportsEsModules) return true;
  var ua = typeof userAgent === 'string' ? userAgent : '';
  if (/Android\s*4\.[0-4]/i.test(ua)) return true;
  var match = ua.match(/Chrome\/(\d+)/i);
  if (match && parseInt(match[1], 10) < 61) return true;
  return false;
}

/**
 * Computes safe canvas device pixel ratio to avoid OOM crashes on Android 4.4.4
 * devices with 512MB - 1GB RAM.
 */
export function getEffectiveRenderDpr(rawDpr: number, legacyMode: boolean): number {
  if (legacyMode) return 1;
  if (!Number.isFinite(rawDpr) || rawDpr <= 0) return 1;
  return clamp(rawDpr, 1, 2);
}

/**
 * Parses human-readable page ranges like "1-3, 5, 7-8" into 0-based sorted unique indices.
 */
export function parsePageRanges(
  input: string,
  totalPages: number
): { indices: number[]; error: string | null } {
  var trimmed = (input || '').trim();
  if (!trimmed) {
    return { indices: [], error: 'Lütfen en az bir sayfa numarası veya aralık girin (ör. 1-3, 5).' };
  }
  if (totalPages <= 0) {
    return { indices: [], error: 'Belgede sayfa bulunmuyor.' };
  }

  var parts = trimmed.split(/[,;]+/);
  var seen: Record<number, boolean> = {};
  var result: number[] = [];

  for (var i = 0; i < parts.length; i += 1) {
    var part = parts[i].trim();
    if (!part) continue;

    if (part.indexOf('-') !== -1) {
      var bounds = part.split('-');
      if (bounds.length !== 2) {
        return { indices: [], error: 'Geçersiz aralık: "' + part + '"' };
      }
      var start = parseInt(bounds[0].trim(), 10);
      var end = parseInt(bounds[1].trim(), 10);
      if (isNaN(start) || isNaN(end) || start < 1 || end < 1) {
        return { indices: [], error: 'Geçersiz sayfa numarası: "' + part + '"' };
      }
      var low = Math.min(start, end);
      var high = Math.max(start, end);
      if (high > totalPages) {
        return {
          indices: [],
          error: 'Sayfa ' + high + ' mevcut değil (toplam ' + totalPages + ' sayfa).',
        };
      }
      for (var p = low; p <= high; p += 1) {
        var idx = p - 1;
        if (!seen[idx]) {
          seen[idx] = true;
          result.push(idx);
        }
      }
    } else {
      var num = parseInt(part, 10);
      if (isNaN(num) || String(num) !== part || num < 1) {
        return { indices: [], error: 'Geçersiz sayfa numarası: "' + part + '"' };
      }
      if (num > totalPages) {
        return {
          indices: [],
          error: 'Sayfa ' + num + ' mevcut değil (toplam ' + totalPages + ' sayfa).',
        };
      }
      var singleIdx = num - 1;
      if (!seen[singleIdx]) {
        seen[singleIdx] = true;
        result.push(singleIdx);
      }
    }
  }

  if (result.length === 0) {
    return { indices: [], error: 'Geçerli bir sayfa aralığı girin.' };
  }

  result.sort(function (a, b) {
    return a - b;
  });
  return { indices: result, error: null };
}

export function reorderArray<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items.slice();
  }
  var copy = items.slice();
  var moved = copy.splice(fromIndex, 1)[0];
  copy.splice(toIndex, 0, moved);
  return copy;
}

/**
 * Thins freehand stroke points by minimum Euclidean distance so older CPUs
 * (Android 4.4.4) render and export smooth ink lines with far fewer vertices.
 */
export function simplifyStrokePoints(
  points: NormalizedPoint[],
  minDistance = 0.004
): NormalizedPoint[] {
  if (points.length <= 2) return points.slice();
  var out: NormalizedPoint[] = [points[0]];
  var last = points[0];
  for (var i = 1; i < points.length - 1; i += 1) {
    var pt = points[i];
    var dx = pt.x - last.x;
    var dy = pt.y - last.y;
    if (dx * dx + dy * dy >= minDistance * minDistance) {
      out.push(pt);
      last = pt;
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

export function formatPageNumber(
  format: PageNumberFormat,
  pageNumber: number,
  totalPages: number
): string {
  if (format === 'slash') return pageNumber + ' / ' + totalPages;
  if (format === 'word') return 'Sayfa ' + pageNumber + ' / ' + totalPages;
  if (format === 'dash') return '— ' + pageNumber + ' —';
  return String(pageNumber);
}

/**
 * Turkish locale-aware case-insensitive full-text search across extracted PDF pages.
 */
export function searchPagesText(
  pages: { pageId: string; text: string }[],
  query: string
): SearchMatch[] {
  var q = (query || '').trim().toLocaleLowerCase('tr');
  if (!q) return [];
  var matches: SearchMatch[] = [];

  for (var i = 0; i < pages.length; i += 1) {
    var rawText = pages[i].text || '';
    var lower = rawText.toLocaleLowerCase('tr');
    var firstIdx = lower.indexOf(q);
    if (firstIdx === -1) continue;

    var count = 0;
    var cursor = 0;
    while (cursor < lower.length) {
      var found = lower.indexOf(q, cursor);
      if (found === -1) break;
      count += 1;
      cursor = found + Math.max(q.length, 1);
    }

    var snippetStart = Math.max(0, firstIdx - 38);
    var snippetEnd = Math.min(rawText.length, firstIdx + q.length + 58);
    var snippet = rawText.slice(snippetStart, snippetEnd).replace(/\s+/g, ' ').trim();
    if (snippetStart > 0) snippet = '…' + snippet;
    if (snippetEnd < rawText.length) snippet = snippet + '…';

    matches.push({
      pageIndex: i,
      pageId: pages[i].pageId,
      snippet: snippet,
      matchCount: count,
    });
  }

  return matches;
}

export function computeDocumentStats(
  pagesText: string[],
  pageCount: number,
  byteSize: number
): DocumentStats {
  var combined = pagesText.join(' ').trim();
  var words = combined ? combined.split(/\s+/).filter(Boolean).length : 0;
  var chars = combined.length;
  var readingMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));

  return {
    pageCount: pageCount,
    wordCount: words,
    charCount: chars,
    readingMinutes: readingMinutes,
    fileSizeFormatted: formatFileSize(byteSize),
  };
}

export interface HistoryStack {
  past: DocumentSnapshot[];
  future: DocumentSnapshot[];
  maxSize: number;
}

export function createHistoryStack(maxSize = 40): HistoryStack {
  return { past: [], future: [], maxSize: maxSize };
}

export function cloneSnapshot(snapshot: DocumentSnapshot): DocumentSnapshot {
  return {
    pages: snapshot.pages.map(function (p) {
      return Object.assign({}, p);
    }),
    annotations: snapshot.annotations.map(function (a) {
      if (a.type === 'draw' || a.type === 'highlight') {
        return Object.assign({}, a, {
          points: a.points.map(function (pt) {
            return { x: pt.x, y: pt.y };
          }),
        });
      }
      return Object.assign({}, a);
    }),
  };
}

export function pushHistory(stack: HistoryStack, current: DocumentSnapshot): HistoryStack {
  var nextPast = stack.past.slice();
  nextPast.push(cloneSnapshot(current));
  if (nextPast.length > stack.maxSize) {
    nextPast.shift();
  }
  return {
    past: nextPast,
    future: [],
    maxSize: stack.maxSize,
  };
}

export function stepUndo(
  stack: HistoryStack,
  current: DocumentSnapshot
): { stack: HistoryStack; snapshot: DocumentSnapshot } | null {
  if (stack.past.length === 0) return null;
  var nextPast = stack.past.slice();
  var prev = nextPast.pop()!;
  var nextFuture = stack.future.slice();
  nextFuture.push(cloneSnapshot(current));
  return {
    stack: { past: nextPast, future: nextFuture, maxSize: stack.maxSize },
    snapshot: prev,
  };
}

export function stepRedo(
  stack: HistoryStack,
  current: DocumentSnapshot
): { stack: HistoryStack; snapshot: DocumentSnapshot } | null {
  if (stack.future.length === 0) return null;
  var nextFuture = stack.future.slice();
  var next = nextFuture.pop()!;
  var nextPast = stack.past.slice();
  nextPast.push(cloneSnapshot(current));
  return {
    stack: { past: nextPast, future: nextFuture, maxSize: stack.maxSize },
    snapshot: next,
  };
}

/**
 * Computes human-readable millimeter dimensions from PDF points (1 pt = 25.4 / 72 mm).
 */
export function pointsToMm(pt: number): number {
  return Math.round((pt * 25.4) / 72);
}

/**
 * Builds an SVG path string from normalized stroke points inside a given pixel size.
 */
export function pointsToSvgPath(
  points: NormalizedPoint[],
  width: number,
  height: number
): string {
  if (points.length === 0) return '';
  var first = points[0];
  if (points.length === 1) {
    var px = (first.x * width).toFixed(1);
    var py = (first.y * height).toFixed(1);
    return 'M ' + px + ' ' + py + ' L ' + px + ' ' + py;
  }
  var d = 'M ' + (first.x * width).toFixed(1) + ' ' + (first.y * height).toFixed(1);
  for (var i = 1; i < points.length; i += 1) {
    d += ' L ' + (points[i].x * width).toFixed(1) + ' ' + (points[i].y * height).toFixed(1);
  }
  return d;
}
