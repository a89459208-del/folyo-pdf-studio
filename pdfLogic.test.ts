import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp,
  computeDocumentStats,
  createHistoryStack,
  createId,
  detectLegacyAndroid,
  formatFileSize,
  formatPageNumber,
  getEffectiveRenderDpr,
  normalizeAngle,
  parsePageRanges,
  pointsToMm,
  pushHistory,
  reorderArray,
  rotateLeft,
  rotateRight,
  searchPagesText,
  shouldUseKitKatTabletEdition,
  simplifyStrokePoints,
  stepRedo,
  stepUndo,
} from './pdfLogic';

test('createId generates unique non-empty strings without crypto.randomUUID', () => {
  const a = createId('ann');
  const b = createId('ann');
  assert.ok(a.startsWith('ann_'));
  assert.notEqual(a, b);
});

test('angle normalization and rotation stay within 0/90/180/270', () => {
  assert.equal(normalizeAngle(0), 0);
  assert.equal(normalizeAngle(360), 0);
  assert.equal(normalizeAngle(-90), 270);
  assert.equal(rotateRight(270), 0);
  assert.equal(rotateLeft(0), 270);
  assert.equal(clamp(15, 0, 10), 10);
});

test('detectLegacyAndroid flags KitKat, old Chrome, and low memory devices', () => {
  const kitKatUA =
    'Mozilla/5.0 (Linux; Android 4.4.4; SM-G355H Build/KTU84P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/33.0.0.0 Mobile Safari/537.36';
  const modernUA =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36';
  assert.equal(detectLegacyAndroid(kitKatUA, 1), true);
  assert.equal(detectLegacyAndroid(modernUA, 8), false);
  assert.equal(detectLegacyAndroid(modernUA, 1), true);
});

test('shouldUseKitKatTabletEdition handles Android 4.4.4, old Chrome, query flags, and ES modules', () => {
  const kitKatTabletUA =
    'Mozilla/5.0 (Linux; Android 4.4.4; SM-T530 Build/KTU84P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/33.0.0.0 Safari/537.36';
  const chrome60UA =
    'Mozilla/5.0 (Linux; Android 7.0; Nexus 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/60.0.0.0 Safari/537.36';
  const modernUA =
    'Mozilla/5.0 (Linux; Android 14; Pixel Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

  assert.equal(shouldUseKitKatTabletEdition(kitKatTabletUA, '', true), true);
  assert.equal(shouldUseKitKatTabletEdition(kitKatTabletUA, '?modern=1', true), false);
  assert.equal(shouldUseKitKatTabletEdition(chrome60UA, '', true), true);
  assert.equal(shouldUseKitKatTabletEdition(modernUA, '', true), false);
  assert.equal(shouldUseKitKatTabletEdition(modernUA, '', false), true);
  assert.equal(shouldUseKitKatTabletEdition(modernUA, '?tablet=1', true), true);
  assert.equal(shouldUseKitKatTabletEdition(modernUA, '?kitkat=1', true), true);
  assert.equal(shouldUseKitKatTabletEdition(modernUA, '?tablet=1&modern=1', true), true);
});

test('getEffectiveRenderDpr caps memory strictly to 1.0 in legacy mode', () => {
  assert.equal(getEffectiveRenderDpr(3, true), 1);
  assert.equal(getEffectiveRenderDpr(3, false), 2);
  assert.equal(getEffectiveRenderDpr(1.5, false), 1.5);
});

test('parsePageRanges parses single pages, ranges, duplicates, and validates bounds', () => {
  assert.deepEqual(parsePageRanges('1-3, 5', 6), { indices: [0, 1, 2, 4], error: null });
  assert.deepEqual(parsePageRanges('4-2, 2', 5), { indices: [1, 2, 3], error: null });
  assert.ok(parsePageRanges('', 5).error !== null);
  assert.ok(parsePageRanges('1-9', 4).error !== null);
  assert.ok(parsePageRanges('abc', 4).error !== null);
});

test('reorderArray moves element cleanly without mutating source', () => {
  const source = ['p1', 'p2', 'p3', 'p4'];
  assert.deepEqual(reorderArray(source, 0, 2), ['p2', 'p3', 'p1', 'p4']);
  assert.deepEqual(source, ['p1', 'p2', 'p3', 'p4']);
});

test('simplifyStrokePoints drops redundant close points while keeping endpoints', () => {
  const raw = [
    { x: 0, y: 0 },
    { x: 0.001, y: 0.001 },
    { x: 0.002, y: 0.001 },
    { x: 0.05, y: 0.05 },
    { x: 0.051, y: 0.051 },
    { x: 0.1, y: 0.1 },
  ];
  const simplified = simplifyStrokePoints(raw, 0.01);
  assert.equal(simplified.length, 3);
  assert.deepEqual(simplified[0], { x: 0, y: 0 });
  assert.deepEqual(simplified[2], { x: 0.1, y: 0.1 });
});

test('searchPagesText performs Turkish-aware case-insensitive search', () => {
  const pages = [
    { pageId: 'p1', text: 'İstanbul tasarım stratejisi ve ürün yol haritası' },
    { pageId: 'p2', text: 'Finansal projeksiyon ve bütçe dağılımı' },
    { pageId: 'p3', text: 'Işık, gölge ve tasarım dili üzerine notlar' },
  ];
  const res = searchPagesText(pages, 'TASARIM');
  assert.equal(res.length, 2);
  assert.equal(res[0].pageId, 'p1');
  assert.equal(res[1].pageId, 'p3');
  const istanbul = searchPagesText(pages, 'istanbul');
  assert.equal(istanbul.length, 1);
  assert.equal(istanbul[0].pageIndex, 0);
});

test('computeDocumentStats and formatters return accurate units', () => {
  const stats = computeDocumentStats(['Bir iki üç dört', 'Beş altı'], 2, 2048);
  assert.equal(stats.pageCount, 2);
  assert.equal(stats.wordCount, 6);
  assert.equal(stats.readingMinutes, 1);
  assert.equal(stats.fileSizeFormatted, '2.0 KB');
  assert.equal(formatFileSize(1024 * 1024 * 2), '2.00 MB');
  assert.equal(formatPageNumber('word', 2, 5), 'Sayfa 2 / 5');
  assert.equal(pointsToMm(595.28), 210);
});

test('undo/redo history stack transitions immutably', () => {
  const s0 = { pages: [], annotations: [] };
  const s1 = {
    pages: [
      { id: 'p1', sourceId: 'blank' as const, sourcePageIndex: 0, rotation: 0 as const, widthPt: 595, heightPt: 842 },
    ],
    annotations: [],
  };
  let stack = createHistoryStack(5);
  stack = pushHistory(stack, s0);
  const undone = stepUndo(stack, s1);
  assert.ok(undone !== null);
  assert.equal(undone.snapshot.pages.length, 0);
  const redone = stepRedo(undone.stack, undone.snapshot);
  assert.ok(redone !== null);
  assert.equal(redone.snapshot.pages.length, 1);
});
