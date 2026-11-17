import { useEffect, useState, type CSSProperties, type RefObject } from 'react';

/**
 * The preview canvas box inside its wrapper. The wrapper is taller or wider than the picture when the
 * panel's shape differs from the composition (letterbox), so an overlay that fills the wrapper and maps
 * 0..1 onto it is stretched; overlays position themselves on this box instead (2026-11-17).
 */
export function useCanvasBoxStyle(canvasRef: RefObject<HTMLCanvasElement | null> | undefined): CSSProperties | undefined {
  const [box, setBox] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  useEffect(() => {
    const canvas = canvasRef?.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const measure = () => setBox(previous => {
      const next = { top: canvas.offsetTop, left: canvas.offsetLeft, width: canvas.offsetWidth, height: canvas.offsetHeight };
      return previous && previous.top === next.top && previous.left === next.left && previous.width === next.width && previous.height === next.height ? previous : next;
    });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    if (canvas.parentElement) observer.observe(canvas.parentElement);
    return () => observer.disconnect();
  }, [canvasRef]);
  return box && box.width > 0 ? { inset: 'auto', top: box.top, left: box.left, width: box.width, height: box.height } : undefined;
}
