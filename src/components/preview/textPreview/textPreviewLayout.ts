import type { CSSProperties } from 'react';
import type { TextClipProperties } from "../../../types/text";
import {
  measureTextWithLetterSpacing,
  wrapTextToShapeLines,
  wrapTextToLines,
} from '../../../services/textLayout';
import type { EditorGeometry, SelectionPolygon, TextSelectionRange } from './textPreviewTypes';
import type { OverlayPoint } from '../editModeOverlayMath';

export function getFontCss(props: TextClipProperties): string {
  const fontStyle = props.fontStyle === 'italic' ? 'italic' : 'normal';
  return `${fontStyle} ${props.fontWeight} ${props.fontSize}px "${props.fontFamily}"`;
}

function selectionLineLeft(
  ctx: Pick<CanvasRenderingContext2D, 'measureText'>,
  lineText: string,
  lineLeft: number,
  lineRight: number,
  lineWidth: number,
  props: TextClipProperties,
): number {
  const textWidth = measureTextWithLetterSpacing(ctx, lineText, props.letterSpacing);
  if (props.textAlign === 'center') {
    return lineLeft + lineWidth / 2 - textWidth / 2;
  }
  if (props.textAlign === 'right') {
    return lineRight - textWidth;
  }
  return lineLeft;
}

function pointString(points: OverlayPoint[]): string {
  return points.map(point => `${point.x},${point.y}`).join(' ');
}

export function buildTextEditorStyle(params: {
  geometry: EditorGeometry;
  textProperties: TextClipProperties;
  draftText: string;
  isEditing: boolean;
}): CSSProperties {
  const { geometry, textProperties, draftText, isEditing } = params;
  const fontSize = Math.max(1, textProperties.fontSize * geometry.scaleY);
  const wrapWidth = Math.max(1, geometry.box.width);
  const lineCount = (() => {
    if (typeof document === 'undefined') {
      return Math.max(1, textProperties.text.split('\n').length);
    }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return Math.max(1, textProperties.text.split('\n').length);
    }
    ctx.font = getFontCss(textProperties);
    if (textProperties.wrapMode === 'none') {
      return Math.max(1, draftText.replace(/\r\n?/g, '\n').split('\n').length);
    }
    return wrapTextToLines(ctx, draftText, wrapWidth, textProperties.letterSpacing).length;
  })();
  const contentHeight = lineCount * textProperties.fontSize * textProperties.lineHeight;
  const verticalInsetSource = textProperties.verticalAlign === 'bottom'
    ? Math.max(0, geometry.box.height - contentHeight)
    : textProperties.verticalAlign === 'middle'
      ? Math.max(0, (geometry.box.height - contentHeight) / 2)
      : 0;

  return {
    left: geometry.corners.tl.x,
    top: geometry.corners.tl.y,
    width: geometry.width,
    height: geometry.height,
    transform: `rotate(${geometry.rotation}rad)`,
    fontFamily: textProperties.fontFamily,
    fontSize,
    fontStyle: textProperties.fontStyle,
    fontWeight: textProperties.fontWeight,
    lineHeight: textProperties.lineHeight,
    letterSpacing: textProperties.letterSpacing * geometry.scaleX,
    textAlign: textProperties.textAlign,
    color: 'transparent',
    caretColor: isEditing ? textProperties.color : 'transparent',
    paddingTop: verticalInsetSource * geometry.scaleY,
  };
}

/** The text's lines as the preview lays them out, for marking ranges in it. */
export interface PreviewTextLayout {
  ctx: CanvasRenderingContext2D;
  lines: ReturnType<typeof wrapTextToShapeLines>;
  lineHeightPx: number;
  geometry: EditorGeometry;
  textProperties: TextClipProperties;
}
export function layoutPreviewText(geometry: EditorGeometry, textProperties: TextClipProperties, text: string): PreviewTextLayout | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.font = getFontCss(textProperties);
  const lineHeightPx = textProperties.fontSize * textProperties.lineHeight;
  const topBaseline = geometry.box.y + textProperties.fontSize;
  const wrap = (baseline: number) => wrapTextToShapeLines(
    ctx,
    text,
    geometry.bounds,
    geometry.box,
    geometry.sourceWidth,
    geometry.sourceHeight,
    textProperties.fontSize,
    textProperties.lineHeight,
    textProperties.letterSpacing,
    baseline,
    textProperties.wrapMode,
  );
  const totalHeight = wrap(topBaseline).length * lineHeightPx;
  const startY = textProperties.verticalAlign === 'bottom'
    ? geometry.box.y + Math.max(0, geometry.box.height - totalHeight) + textProperties.fontSize
    : textProperties.verticalAlign === 'middle'
      ? geometry.box.y + Math.max(0, (geometry.box.height - totalHeight) / 2) + textProperties.fontSize
      : topBaseline;
  return { ctx, lines: wrap(startY), lineHeightPx, geometry, textProperties };
}

/** Source x of position `index` of a line's text. */
function lineX(layout: PreviewTextLayout, line: PreviewTextLayout['lines'][number], index: number): number {
  const { ctx, textProperties } = layout;
  const leftEdge = selectionLineLeft(ctx, line.text, line.left, line.right, line.width, textProperties);
  return leftEdge + measureTextWithLetterSpacing(ctx, line.text.slice(0, index), textProperties.letterSpacing);
}
function quad(layout: PreviewTextLayout, left: number, right: number, line: PreviewTextLayout['lines'][number]): string {
  const yTop = line.y - layout.textProperties.fontSize;
  const yBottom = yTop + layout.lineHeightPx;
  return pointString([
    layout.geometry.projectSourcePoint(left, yTop),
    layout.geometry.projectSourcePoint(right, yTop),
    layout.geometry.projectSourcePoint(right, yBottom),
    layout.geometry.projectSourcePoint(left, yBottom),
  ]);
}

/** One polygon per line for the characters from `selectionStart` to `selectionEnd`. */
export function rangePolygons(layout: PreviewTextLayout, selectionStart: number, selectionEnd: number, id = 'selection'): SelectionPolygon[] {
  const polygons: SelectionPolygon[] = [];
  for (let index = 0; index < layout.lines.length; index += 1) {
    const line = layout.lines[index]!;
    const start = Math.max(selectionStart, line.start);
    const end = Math.min(selectionEnd, line.end);
    if (end <= start || line.text.length === 0) continue;

    const visualStart = Math.max(0, Math.min(line.text.length, start - line.start));
    const visualEnd = Math.max(visualStart, Math.min(line.text.length, end - line.start));
    if (visualEnd <= visualStart) continue;
    const selectedLeft = lineX(layout, line, visualStart);
    const selectedRight = lineX(layout, line, visualEnd);
    if (selectedRight <= selectedLeft) continue;
    polygons.push({ id: `${id}-${index}-${start}-${end}`, points: quad(layout, selectedLeft, selectedRight, line) });
  }
  return polygons;
}

/** A caret at position `index`: a thin polygon of the line's height, and the point above it for a name. */
export function caretPolygon(layout: PreviewTextLayout, index: number): { points: string; top: OverlayPoint } | null {
  const { lines, textProperties, geometry } = layout;
  if (!lines.length) return null;
  const line = lines.find(candidate => index >= candidate.start && index <= candidate.end) ?? lines.at(-1)!;
  const x = lineX(layout, line, Math.max(0, Math.min(line.text.length, index - line.start)));
  const width = 2 / Math.max(0.0001, geometry.scaleX);
  return {
    points: quad(layout, x - width / 2, x + width / 2, line),
    top: geometry.projectSourcePoint(x, line.y - textProperties.fontSize),
  };
}

export function buildSelectionPolygons(params: {
  geometry: EditorGeometry;
  textProperties: TextClipProperties;
  draftText: string;
  isEditing: boolean;
  textSelection: TextSelectionRange;
}): SelectionPolygon[] {
  const { geometry, textProperties, draftText, isEditing, textSelection } = params;
  if (!isEditing || textSelection.start === textSelection.end) {
    return [];
  }
  const layout = layoutPreviewText(geometry, textProperties, draftText);
  if (!layout) return [];
  return rangePolygons(
    layout,
    Math.min(textSelection.start, textSelection.end),
    Math.max(textSelection.start, textSelection.end),
  );
}
