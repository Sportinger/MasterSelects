import { useSettingsStore } from '../../../../stores/settingsStore';
import { NODE_CABLE_STYLES } from './cableRoute';
import { msg, t } from '../../../../i18n';

const LABELS = { curved: msg('Lines: Curved'), angular: msg('Lines: Angular'), smart: msg('Lines: Smart') } as const;
// Each title names the current style and the one a click switches to (order of NODE_CABLE_STYLES).
const TITLES = {
  curved: msg('Curved cables. Click for angular lines.'),
  angular: msg('Straight cables with hard corners. Click for smart lines.'),
  smart: msg('Orthogonal cable lanes with rounded corners. Click for curved lines.'),
} as const;

/** Signal dots are decorative; hiding them during playback frees the preview's frame budget. */
export function NodePlaybackSignalsButton() {
  const enabled = useSettingsStore(state => state.nodePlaybackSignals);
  const setEnabled = useSettingsStore(state => state.setNodePlaybackSignals);
  return <button type="button" className="node-workspace-toolbar-button" aria-pressed={enabled}
    title={enabled ? t('Signal dots flow along cables during playback. Click to hide them for smoother playback.') : t('Show signal dots flowing along cables during playback')}
    onClick={event => { setEnabled(!enabled); if (event.detail > 0) event.currentTarget.blur(); }}>
    {t('Signals')}
  </button>;
}

/** Toggles cables that route around cards; combines with every cable style. */
export function NodeCableAvoidButton() {
  const enabled = useSettingsStore(state => state.nodeCableAvoid);
  const setEnabled = useSettingsStore(state => state.setNodeCableAvoid);
  return <button type="button" className="node-workspace-toolbar-button" aria-pressed={enabled}
    title={enabled ? t('Cables route around cards and unrelated effect groups. Click for direct cables.') : t('Route cables around cards and unrelated effect groups')}
    onClick={event => { setEnabled(!enabled); if (event.detail > 0) event.currentTarget.blur(); }}>
    {t('Avoid')}
  </button>;
}

/** Cycles the node editor's cable routing; the choice is a persisted editor preference. */
export function NodeCableStyleButton() {
  const style = useSettingsStore(state => state.nodeCableStyle);
  const setStyle = useSettingsStore(state => state.setNodeCableStyle);
  const next = NODE_CABLE_STYLES[(NODE_CABLE_STYLES.indexOf(style) + 1) % NODE_CABLE_STYLES.length];
  return <button type="button" className="node-workspace-toolbar-button"
    title={t(TITLES[style])}
    onClick={event => { setStyle(next); if (event.detail > 0) event.currentTarget.blur(); }}>
    {t(LABELS[style])}
  </button>;
}
