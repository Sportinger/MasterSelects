import './SceneOverlayMarks.css';
import type { SceneOverlayMark } from './sceneOverlayMarkPlans';

const NAME_LINE_HEIGHT = 13;
/** Below the badge, clear of the gizmo arrows that point right and up. */
const NAME_OFFSET = 30;

/** Names of objects at the same spot are stacked instead of printed over each other. */
function stackNames(marks: SceneOverlayMark[]): Map<string, number> {
  const taken = new Map<string, number>();
  const rows = new Map<string, number>();
  for (const mark of marks) {
    if (mark.type !== 'name') continue;
    const spot = `${Math.round(mark.x / 32)}:${Math.round(mark.y / 32)}`;
    const row = taken.get(spot) ?? 0;
    taken.set(spot, row + 1);
    rows.set(mark.key, row);
  }
  return rows;
}

/** Points, names and light shapes of the 3D scene; drawn only, never clickable. */
export function SceneOverlayMarks({ canvasSize, marks }: {
  canvasSize: { width: number; height: number };
  marks: SceneOverlayMark[];
}) {
  if (marks.length === 0) return null;
  const nameRows = stackNames(marks);
  return (
    <svg
      aria-hidden="true"
      className="preview-scene-marks"
      height={canvasSize.height}
      viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`}
      width={canvasSize.width}
    >
      {marks.map((mark) => {
        switch (mark.type) {
          case 'world-origin':
            return (
              <path key={mark.key} className="preview-scene-world-origin"
                d={`M${mark.x - 9} ${mark.y}h18M${mark.x} ${mark.y - 9}v18M${mark.x - 5} ${mark.y}a5 5 0 1 0 10 0a5 5 0 1 0-10 0`} />
            );
          case 'origin':
            return <circle key={mark.key} className="preview-scene-origin" cx={mark.x} cy={mark.y} r={3} />;
          case 'name':
            return (
              <text key={mark.key} className="preview-scene-name" x={mark.x}
                y={mark.y + NAME_OFFSET + (nameRows.get(mark.key) ?? 0) * NAME_LINE_HEIGHT}>
                {mark.text}
              </text>
            );
          case 'light':
            return <path key={mark.key} className="preview-scene-light-shape" d={mark.d} style={{ stroke: mark.color }} />;
        }
      })}
    </svg>
  );
}
