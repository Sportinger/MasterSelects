import type { SharedTextState } from '../collab/text/sharedText';
import type { TextBoundsPath } from './masks';

export type TextNodeStage = 'content' | 'typography' | 'layout' | 'fill' | 'stroke' | 'shadow' | 'render';

/** Drives a text clip's {value} from another clip's numeric property, e.g. a video's speed. */
export interface TextValueLink {
  clipId: string;
  property: string;             // property registry path, e.g. 'speed', 'opacity', 'position.x'
}

/** How a partially revealed text draws its glyph slots (see services/text/textReveal). */
export type TextRevealMode = 'typewriter' | 'decode' | 'fade' | 'rise';

// Text clip typography properties
export interface TextClipProperties {
  // Content
  text: string;                 // may contain {value}/{time} tokens (see textValueTemplate)
  /** Merge state for typing together in a shared project (collab/text/sharedText.ts); only `text` steps write it. */
  textCrdt?: SharedTextState;
  value?: number;               // keyframeable number substituted into {value} tokens
  valueLink?: TextValueLink;    // when set, {value} follows another clip's numeric property

  // Per-character reveal animation; reveal is keyframeable as text.reveal
  reveal?: number;              // 0-1 progress, 1 (default) = fully visible
  revealMode?: TextRevealMode;  // default typewriter
  revealSpread?: number;        // decode: scrambled glyphs ahead; fade/rise: soft edge width, in characters
  revealCursor?: boolean;       // typewriter/decode: block cursor at the reveal head

  // Typography
  fontFamily: string;           // e.g., 'Roboto', 'Open Sans'
  fontSize: number;             // in pixels
  fontWeight: number;           // 100-900
  fontStyle: 'normal' | 'italic';

  // Color
  color: string;                // hex or rgba

  // Alignment
  textAlign: 'left' | 'center' | 'right';
  verticalAlign: 'top' | 'middle' | 'bottom';

  // Spacing
  lineHeight: number;           // multiplier (1.2 = 120%)
  letterSpacing: number;        // pixels

  // Area text box (paragraph text)
  boxEnabled?: boolean;          // When true, wraps and clips text inside the box
  boxX?: number;                 // Box origin in text canvas pixels
  boxY?: number;
  boxWidth?: number;
  boxHeight?: number;
  wrapMode?: 'word' | 'none';    // Area text: word-wrap by default; none preserves only explicit line breaks
  textBounds?: TextBoundsPath;    // AE-style editable paragraph bounds/path

  // Stroke (outline)
  strokeEnabled: boolean;
  strokeColor: string;
  strokeWidth: number;          // pixels

  // Shadow
  shadowEnabled: boolean;
  shadowColor: string;
  shadowOffsetX: number;        // pixels
  shadowOffsetY: number;
  shadowBlur: number;           // pixels

  // Text on Path (bezier curve)
  pathEnabled: boolean;
  pathPoints: { x: number; y: number; handleIn: { x: number; y: number }; handleOut: { x: number; y: number } }[];
}

export interface Text3DProperties {
  text: string;
  /** Merge state for typing together in a shared project (collab/text/sharedText.ts); only `text` steps write it. */
  textCrdt?: SharedTextState;
  fontFamily: 'helvetiker' | 'optimer' | 'gentilis';
  fontWeight: 'regular' | 'bold';
  size: number;
  depth: number;
  color: string;
  letterSpacing: number;
  lineHeight: number;
  textAlign: 'left' | 'center' | 'right';
  curveSegments: number;
  bevelEnabled: boolean;
  bevelThickness: number;
  bevelSize: number;
  bevelSegments: number;
}
