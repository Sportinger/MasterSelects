import { useCallback, type ChangeEvent } from 'react';
import {
  MAX_SHORTCUT_DISPLAY_SCALE,
  MIN_SHORTCUT_DISPLAY_SCALE,
  useSettingsStore,
  type PreviewQuality,
  type GPUPowerPreference,
  type TimelineZoomAnchor,
} from '../../../stores/settingsStore';
import { requestShortcutDisplayPreview } from '../shortcutDisplayPreview';
import { OutputSettings } from './OutputSettings';
import { AIFeaturesSettings } from './AIFeaturesSettings';
import { AgentAccessSettings } from './AgentAccessSettings';
import { ProductAnalyticsSettings } from './ProductAnalyticsSettings';
import { ScrubCacheSettings } from './ScrubCacheSettings';
import { UndurableMediaCopySetting } from './UndurableMediaCopySetting';
import { isLegacyMobileDockLayoutEnabled } from '../../../stores/dockStore/legacyMobileLayout';
import { t } from '../../../i18n';
import { LanguageSetting } from './LanguageSetting';

export function GeneralSettings() {
  const {
    copyMediaToProject,
    timelineZoomAnchor,
    deselectClipOnRepeatClick,
    automaticMobileLayoutEnabled,
    showShortcutDisplay,
    shortcutDisplayScale,
    previewQuality,
    gpuPowerPreference,
    setCopyMediaToProject,
    setTimelineZoomAnchor,
    setDeselectClipOnRepeatClick,
    setAutomaticMobileLayoutEnabled,
    setShowShortcutDisplay,
    setShortcutDisplayScale,
    setPreviewQuality,
    setGpuPowerPreference,
  } = useSettingsStore();

  const handleShortcutDisplayToggle = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setShowShortcutDisplay(event.target.checked);
    requestShortcutDisplayPreview();
  }, [setShowShortcutDisplay]);

  const handleShortcutDisplayScaleChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setShortcutDisplayScale(Number(event.target.value));
    requestShortcutDisplayPreview();
  }, [setShortcutDisplayScale]);

  const shortcutDisplayScalePercent = Math.round(shortcutDisplayScale * 100);

  return (
    <div className="settings-category-content">
      <h2>{t('General')}</h2>

      <LanguageSetting />

      {/* Import */}
      <div className="settings-group">
        <div className="settings-group-title">{t('Import')}</div>

        <label className="settings-row">
          <span className="settings-label">{t('Copy media to project folder')}</span>
          <input
            type="checkbox"
            checked={copyMediaToProject}
            onChange={(e) => setCopyMediaToProject(e.target.checked)}
            className="settings-checkbox"
          />
        </label>
        <p className="settings-hint">
          {t("When importing clips, copy them to the project's Raw folder for easier relinking.")}
        </p>
        <UndurableMediaCopySetting />
      </div>

      <div className="settings-group">
        <div className="settings-group-title">{t('Project storage')}</div>
        <p className="settings-hint">{t('Project changes save continuously. Ctrl+S waits for all accepted changes and workspace data to finish saving. Named versions are managed in History.')}</p>
      </div>

      <ProductAnalyticsSettings />

      {/* Timeline */}
      <div className="settings-group">
        <div className="settings-group-title">{t('Timeline')}</div>

        <label className="settings-row">
          <span className="settings-label">{t('Zoom Anchor')}</span>
          <select
            value={timelineZoomAnchor}
            onChange={(e) => setTimelineZoomAnchor(e.target.value as TimelineZoomAnchor)}
            className="settings-select"
          >
            <option value="mouse">{t('Mouse Pointer')}</option>
            <option value="playhead">{t('Playhead')}</option>
          </select>
        </label>
        <p className="settings-hint">
          {t('Controls whether Ctrl/Alt+scroll zooms toward the cursor or the playhead.')}
        </p>

        <label className="settings-row">
          <span className="settings-label">{t('Deselect selected clips on repeat click')}</span>
          <input
            type="checkbox"
            checked={deselectClipOnRepeatClick}
            onChange={(event) => setDeselectClipOnRepeatClick(event.target.checked)}
            className="settings-checkbox"
          />
        </label>
        <p className="settings-hint">
          {t('Off by default: clicking a selected clip keeps it selected. Enable to deselect it instead.')}
        </p>
      </div>

      {/* Layout: hidden while the legacy Mobile dock layout is off (legacyMobileLayout.ts). */}
      {isLegacyMobileDockLayoutEnabled() && (
        <div className="settings-group">
          <div className="settings-group-title">{t('Layout')}</div>

          <label className="settings-row">
            <span className="settings-label">{t('Automatically use Mobile layout when space is limited')}</span>
            <input
              type="checkbox"
              checked={automaticMobileLayoutEnabled}
              onChange={(event) => setAutomaticMobileLayoutEnabled(event.target.checked)}
              className="settings-checkbox"
            />
          </label>
          <p className="settings-hint">
            {t('Switches to H/V Mobile below 900 px. Detected mobile devices always use Mobile; your previous desktop layout returns when the mobile condition ends.')}
          </p>
        </div>
      )}

      {/* Input Display */}
      <div className="settings-group">
        <div className="settings-group-title">{t('Input Display')}</div>

        <label className="settings-row">
          <span className="settings-label">{t('Show shortcuts and mouse clicks')}</span>
          <input
            type="checkbox"
            checked={showShortcutDisplay}
            onChange={handleShortcutDisplayToggle}
            className="settings-checkbox"
          />
        </label>
        <p className="settings-hint">
          {t('Recent key presses, clicks, drags, and wheel gestures appear near the bottom-left of the app.')}
        </p>

        <label className="settings-row shortcut-display-size-row">
          <span className="settings-label">{t('Size')}</span>
          <span className="shortcut-display-size-control">
            <input
              type="range"
              min={MIN_SHORTCUT_DISPLAY_SCALE}
              max={MAX_SHORTCUT_DISPLAY_SCALE}
              step={0.05}
              value={shortcutDisplayScale}
              onChange={handleShortcutDisplayScaleChange}
              onFocus={() => requestShortcutDisplayPreview()}
              onPointerDown={() => requestShortcutDisplayPreview(5000)}
              onPointerUp={() => requestShortcutDisplayPreview()}
              className="settings-range"
            />
            <span className="shortcut-display-size-value">{shortcutDisplayScalePercent}%</span>
          </span>
        </label>
      </div>

      {/* Output */}
      <OutputSettings embedded />

      {/* Preview */}
      <div className="settings-group">
        <div className="settings-group-title">{t('Preview')}</div>

        <label className="settings-row">
          <span className="settings-label">{t('Preview Resolution')}</span>
          <select
            value={previewQuality}
            onChange={(e) => setPreviewQuality(Number(e.target.value) as PreviewQuality)}
            className="settings-select"
          >
            <option value={1}>{t('Full (100%)')}</option>
            <option value={0.5}>{t('Half (50%)')}</option>
            <option value={0.25}>{t('Quarter (25%)')}</option>
          </select>
        </label>
        <p className="settings-hint">{t('Lower resolution improves playback performance.')}</p>

        <p className="settings-hint">
          {t('Transparency grid is per-tab. Toggle it using the checkerboard button in each preview panel.')}
        </p>
      </div>

      {/* Performance */}
      <ScrubCacheSettings />
      <div className="settings-group">
        <div className="settings-group-title">{t('Performance')}</div>

        <label className="settings-row">
          <span className="settings-label">{t('GPU Power Preference')}</span>
          <select
            value={gpuPowerPreference}
            onChange={(e) => setGpuPowerPreference(e.target.value as GPUPowerPreference)}
            className="settings-select"
          >
            <option value="high-performance">{t('High Performance (Discrete GPU)')}</option>
            <option value="low-power">{t('Low Power (Integrated GPU)')}</option>
          </select>
        </label>
        <p className="settings-hint">
          {t('Requires page reload to take effect.')}
        </p>
      </div>

      {/* AI Features */}
      <AIFeaturesSettings embedded />

      <AgentAccessSettings />
    </div>
  );
}
