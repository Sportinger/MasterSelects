import { useRef, type PointerEvent } from 'react';
import { extendStroke, mayAddStroke, type Stroke } from '../../collab/comments/reviewComments';
import './Review.css';

interface SketchLayerProps { strokes: readonly Stroke[]; /** Set while the pen is on. */ onChange?: (strokes: Stroke[]) => void; color?: string }
const path = ({ points }: Stroke): string => points.length === 2 ? `M${points[0]} ${points[1]}l0.0001 0` : points.reduce((text, value, index) => text + (index % 2 ? ` ${value}` : `${index ? 'L' : 'M'}${value}`), '');

/** Lines drawn on the picture. Fills its positioned parent, which has the shape of the picture. */
export function SketchLayer({ strokes, onChange, color = '#ff5a4f' }: SketchLayerProps) {
  const current = useRef<Stroke | null>(null), before = useRef<Stroke[]>([]);
  const draw = (event: PointerEvent<SVGSVGElement>) => {
    if (!current.current || !onChange) return;
    const box = event.currentTarget.getBoundingClientRect(), next = extendStroke(current.current, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
    if (next !== current.current) { current.current = next; onChange([...before.current, next]); }
  };
  const stop = (event: PointerEvent) => { if (current.current) { event.stopPropagation(); current.current = null; } };
  return (
    <svg className="sketch-layer" data-drawing={!!onChange} viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"
      onPointerDown={event => { if (!onChange || event.button || !mayAddStroke(strokes)) return; event.stopPropagation(); event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); before.current = [...strokes]; current.current = { color, points: [] }; draw(event); }}
      onPointerMove={draw} onPointerUp={stop} onPointerCancel={stop} onMouseDown={event => { if (onChange) event.stopPropagation(); }}>
      {strokes.map((stroke, index) => <path key={index} d={path(stroke)} stroke={stroke.color} />)}
    </svg>
  );
}
