/**
 * The keyframe diamond: the one icon of every "Add keyframe" switch in the inspectors.
 * Its outline follows the button colour; `.keyframe-toggle.recording` fills it
 * (shared-controls.css), as in the Transform section.
 */
export function KeyframeDiamondIcon() {
  return (
    <svg className="keyframe-diamond-icon" viewBox="0 0 8 8" width="8" height="8" aria-hidden="true" focusable="false">
      <path d="M4 0.75 L7.25 4 L4 7.25 L0.75 4 Z" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
