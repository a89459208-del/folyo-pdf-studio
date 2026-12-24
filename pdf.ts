export type ToolType =
  | 'select'
  | 'pan'
  | 'text'
  | 'highlight'
  | 'draw'
  | 'shape'
  | 'note'
  | 'signature'
  | 'image'
  | 'redact'
  | 'stamp';

export type ShapeKind = 'rect' | 'circle' | 'line' | 'arrow' | 'check' | 'cross';

export type ViewMode = 'single' | 'continuous' | 'spread';

export type ReadingFilter = 'none' | 'sepia' | 'night' | 'contrast';

export type SidebarTab = 'pages' | 'annotations' | 'content';

export type StampPreset =
  | 'ONAYLANDI'
  | 'İNCELENDİ'
  | 'GİZLİ'
  | 'TASLAK'
  | 'ACİL'
  | 'KOPYA';

export interface NormalizedPoint {
  x: number; // 0..1 relative to rendered page width
  y: number; // 0..1 relative to rendered page height
}

export interface BaseAnnotation {
  id: string;
  pageId: string;
  type: Exclude<ToolType, 'select' | 'pan'>;
  color: string;
  opacity: number; // 0.1..1
  createdAt: number;
}

export interface TextAnnotation extends BaseAnnotation {
  type: 'text';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSize: number; // relative base pt (scaled with viewport)
  bold: boolean;
  italic: boolean;
  bgColor: string; // 'transparent' or hex
  align: 'left' | 'center' | 'right';
}

export interface StrokeAnnotation extends BaseAnnotation {
  type: 'draw' | 'highlight';
  points: NormalizedPoint[];
  strokeWidth: number; // base px at scale 1
}

export interface ShapeAnnotation extends BaseAnnotation {
  type: 'shape';
  shapeKind: ShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeWidth: number;
  fillColor: string; // 'transparent' or hex
}

export interface NoteAnnotation extends BaseAnnotation {
  type: 'note';
  x: number;
  y: number;
  text: string;
  author: string;
}

export interface ImageAnnotation extends BaseAnnotation {
  type: 'image' | 'signature';
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl: string;
  label?: string;
}

export interface RedactAnnotation extends BaseAnnotation {
  type: 'redact';
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
}

export interface StampAnnotation extends BaseAnnotation {
  type: 'stamp';
  x: number;
  y: number;
  width: number;
  height: number;
  stampText: StampPreset;
  rotation: number; // degrees
}

export type Annotation =
  | TextAnnotation
  | StrokeAnnotation
  | ShapeAnnotation
  | NoteAnnotation
  | ImageAnnotation
  | RedactAnnotation
  | StampAnnotation;

export interface PdfSourceEntry {
  id: string;
  name: string;
  bytes: Uint8Array;
}

export interface PageDescriptor {
  id: string;
  sourceId: string | 'blank';
  sourcePageIndex: number; // 0-based inside source PDF
  rotation: 0 | 90 | 180 | 270;
  widthPt: number;
  heightPt: number;
}

export interface DocumentMeta {
  title: string;
  author: string;
  subject: string;
  keywords: string;
}

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  color: string;
  opacity: number; // 0.05..0.6
  fontSize: number; // 24..120
  angle: number; // -60..60
  tiled: boolean;
}

export type HeaderFooterPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export type PageNumberFormat = 'slash' | 'word' | 'dash' | 'simple';

export interface HeaderFooterConfig {
  enabled: boolean;
  position: HeaderFooterPosition;
  format: PageNumberFormat;
  prefixText: string;
  color: string;
  fontSize: number;
}

export interface SavedSignature {
  id: string;
  name: string;
  dataUrl: string;
  createdAt: number;
}

export interface DocumentSnapshot {
  pages: PageDescriptor[];
  annotations: Annotation[];
}

export interface SearchMatch {
  pageIndex: number;
  pageId: string;
  snippet: string;
  matchCount: number;
}

export interface DocumentStats {
  pageCount: number;
  wordCount: number;
  charCount: number;
  readingMinutes: number;
  fileSizeFormatted: string;
}

export interface ToolStyleSettings {
  color: string;
  highlightColor: string;
  fillColor: string;
  textBgColor: string;
  strokeWidth: number;
  highlightWidth: number;
  fontSize: number;
  opacity: number;
  bold: boolean;
  italic: boolean;
  textAlign: 'left' | 'center' | 'right';
  shapeKind: ShapeKind;
  stampPreset: StampPreset;
}

export type ModalType =
  | null
  | 'signature'
  | 'watermark'
  | 'headerFooter'
  | 'export'
  | 'split'
  | 'organize'
  | 'metadata'
  | 'shortcuts';
