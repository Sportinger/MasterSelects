import { useTimelineStore } from '../../../stores/timeline';
import type { Composition } from '../../../stores/mediaStore/types';
import type { PreviewOverlayFlags } from '../../../services/previewOverlayCatalog';
import { sanitizeTimelineFrameRate } from '../../../utils/timelineFrameQuantization';
import { formatTimelineTimecode } from '../../timeline/utils/timelineGrid';
import './PreviewFrameGuides.css';

/** EBU R 95 safe areas for 16:9 and wider, as a share of the picture. */
const ACTION_SAFE = 0.93;
const TITLE_SAFE = 0.9;
const CENTER_CROSS_PX = 14;

interface PreviewFrameGuidesProps {
  composition: Composition | undefined;
  overlays: PreviewOverlayFlags;
  /** Where the picture sits inside the preview, in CSS pixels. */
  picture: { x: number; y: number; width: number; height: number };
}

function SafeFrame({ className, height, share, width }: { className: string; height: number; share: number; width: number }) {
  return (
    <rect className={className} height={height * share} width={width * share} x={(width * (1 - share)) / 2} y={(height * (1 - share)) / 2} />
  );
}

/** Safe areas, thirds, center cross and border over the picture; drawn only, never clickable. */
export function PreviewFrameGuides({ composition, overlays, picture }: PreviewFrameGuidesProps) {
  const { width, height } = picture;
  const { actionSafe, canvasBorder, centerCross, infoText, thirds, titleSafe } = overlays;
  if (width <= 0 || height <= 0) return null;
  const hasLines = actionSafe || canvasBorder || centerCross || thirds || titleSafe;
  if (!hasLines && !infoText) return null;
  return (
    <div className="preview-frame-guides" style={{ left: picture.x, top: picture.y, width, height }}>
      {hasLines && (
        <svg aria-hidden="true" height={height} width={width}>
          {thirds && (
            <path className="preview-frame-thirds"
              d={`M${width / 3} 0V${height}M${(width * 2) / 3} 0V${height}M0 ${height / 3}H${width}M0 ${(height * 2) / 3}H${width}`} />
          )}
          {actionSafe && <SafeFrame className="preview-frame-action-safe" height={height} share={ACTION_SAFE} width={width} />}
          {titleSafe && <SafeFrame className="preview-frame-title-safe" height={height} share={TITLE_SAFE} width={width} />}
          {centerCross && (
            <path className="preview-frame-center"
              d={`M${width / 2 - CENTER_CROSS_PX} ${height / 2}h${CENTER_CROSS_PX * 2}M${width / 2} ${height / 2 - CENTER_CROSS_PX}v${CENTER_CROSS_PX * 2}`} />
          )}
          {canvasBorder && <rect className="preview-frame-border" height={Math.max(0, height - 1)} width={Math.max(0, width - 1)} x={0.5} y={0.5} />}
        </svg>
      )}
      {infoText && composition && <PreviewInfoText composition={composition} />}
    </div>
  );
}

function PreviewInfoText({ composition }: { composition: Composition }) {
  const playheadPosition = useTimelineStore((state) => state.playheadPosition);
  const frameRate = sanitizeTimelineFrameRate(composition.frameRate);
  return (
    <div className="preview-info-text">
      <span>{composition.name}</span>
      <span>{composition.width} × {composition.height}{composition.still ? '' : ` · ${frameRate} fps`}</span>
      {!composition.still && <span>{formatTimelineTimecode(playheadPosition, frameRate)}</span>}
    </div>
  );
}
