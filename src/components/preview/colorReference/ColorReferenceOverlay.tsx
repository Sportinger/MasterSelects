import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { useColorReferenceStore } from '../../../services/colorGrades/colorReference';
import './ColorReferenceOverlay.css';

const blurAfterPointer = (event: ReactPointerEvent<HTMLElement>) => event.currentTarget.blur();

/**
 * Shows the color reference still against the live preview: a wipe with a draggable line, or both
 * side by side (the live canvas is scaled into its half, the reference fills the other). The canvas
 * keeps rendering at full size, so the grade and scopes are unchanged by the comparison.
 */
export function ColorReferenceOverlay({ canvasRef }: { canvasRef: RefObject<HTMLCanvasElement | null> }) {
  const { reference, capturing, error, mode, split, swapped, hidden, setMode, setSplit, toggleSwapped, toggleHidden, clear } = useColorReferenceStore();
  const rootRef = useRef<HTMLDivElement>(null);
  const active = Boolean(reference) && !hidden;
  const side = active && mode === 'side';
  // The preview wrapper is taller than the picture (letterbox), so the overlay follows the canvas box.
  const [box, setBox] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const measure = () => setBox({ top: canvas.offsetTop, left: canvas.offsetLeft, width: canvas.offsetWidth, height: canvas.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    if (canvas.parentElement) observer.observe(canvas.parentElement);
    return () => observer.disconnect();
  }, [canvasRef]);

  // Side by side: move the live canvas into its half for as long as the mode is on.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !side) return;
    const previous = { transform: canvas.style.transform, transformOrigin: canvas.style.transformOrigin };
    canvas.style.transformOrigin = '50% 50%';
    canvas.style.transform = `translateX(${swapped ? -25 : 25}%) scale(0.5)`;
    return () => {
      canvas.style.transform = previous.transform;
      canvas.style.transformOrigin = previous.transformOrigin;
    };
  }, [canvasRef, side, swapped]);

  if (!reference && !capturing && !error) return null;

  const startWipeDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const root = rootRef.current;
    if (!root) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const move = (clientX: number) => {
      const rect = root.getBoundingClientRect();
      if (rect.width > 0) setSplit((clientX - rect.left) / rect.width);
    };
    move(event.clientX);
    const target = event.currentTarget;
    const onMove = (moveEvent: PointerEvent) => move(moveEvent.clientX);
    const onUp = () => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  };

  const percent = `${(split * 100).toFixed(2)}%`;
  const imageStyle = !active ? undefined : side
    ? { left: swapped ? '50%' : 0, width: '50%' }
    : { clipPath: swapped ? `inset(0 0 0 ${percent})` : `inset(0 calc(100% - ${percent}) 0 0)` };

  return (
    <div ref={rootRef} className={`color-reference-overlay${side ? ' is-side' : ''}`}
      style={box && box.width > 0 ? { inset: 'auto', top: box.top, left: box.left, width: box.width, height: box.height } : undefined}>
      {active && reference && <img className="color-reference-image" src={reference.url} alt={`Color reference ${reference.label}`} style={imageStyle} draggable={false} />}
      {active && !side && (
        <div className="color-reference-wipe" style={{ left: percent }} onPointerDown={startWipeDrag}
          role="slider" aria-label="Reference wipe position" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(split * 100)} tabIndex={0}
          onKeyDown={event => {
            if (event.key === 'ArrowLeft') setSplit(split - 0.02);
            if (event.key === 'ArrowRight') setSplit(split + 0.02);
          }} />
      )}
      {active && side && <div className="color-reference-divider" />}
      <div className="color-reference-bar" role="toolbar" aria-label="Color reference" onPointerUp={event => {
        const button = (event.target as HTMLElement).closest('button');
        if (button) button.blur();
      }}>
        {capturing && <span className="color-reference-label">Capturing reference…</span>}
        {!capturing && error && !reference && <span className="color-reference-label is-error">{error}</span>}
        {reference && <>
          <span className="color-reference-label" title={`Reference: ${reference.label}`}>Ref {reference.label}</span>
          <button type="button" aria-pressed={mode === 'wipe' && !hidden} className={mode === 'wipe' && !hidden ? 'is-on' : ''} onClick={() => setMode('wipe')}>Wipe</button>
          <button type="button" aria-pressed={mode === 'side' && !hidden} className={mode === 'side' && !hidden ? 'is-on' : ''} onClick={() => setMode('side')}>Side by side</button>
          <button type="button" title="Reference on the other side" aria-label="Swap reference side" onClick={toggleSwapped}>&#8644;</button>
          <button type="button" aria-pressed={hidden} title={hidden ? 'Show the reference' : 'Hide the reference'} onClick={toggleHidden}>{hidden ? 'Show' : 'Hide'}</button>
        </>}
        <button type="button" title="Remove the reference" aria-label="Remove color reference" onPointerUp={blurAfterPointer} onClick={clear}>&times;</button>
      </div>
    </div>
  );
}
