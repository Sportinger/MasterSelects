import { useState } from 'react';
import { useSettingsStore, type GPUPowerPreference } from '../../../stores/settingsStore';
import {
  isNativeLinuxPreviewPresentActive,
  isNativeLinuxPreviewPresentRequested,
  prefersSoftwareTimelineCanvas,
  setNativeLinuxPreviewPresentRequested,
} from '../../../utils/canvasPlatform';
import { ScrubCacheSettings } from './ScrubCacheSettings';
import { t } from '../../../i18n';

/** Linux only: experimental native WebGPU presentation of the previews (docs/Features/Linux-Mesa-GPU.md). */
function LinuxPreviewPresentSetting() {
  const [requested, setRequested] = useState(isNativeLinuxPreviewPresentRequested);
  const pendingReload = requested !== isNativeLinuxPreviewPresentActive();
  return (
    <>
      <label className="settings-row">
        <span className="settings-label">{t('Native GPU preview presentation (Linux, experimental)')}</span>
        <input
          type="checkbox"
          checked={requested}
          onChange={(event) => {
            setNativeLinuxPreviewPresentRequested(event.target.checked);
            setRequested(event.target.checked);
          }}
          className="settings-checkbox"
        />
      </label>
      <p className="settings-hint">
        Off by default: previews render on the GPU and are painted through the main thread, because Mesa can
        leave a WebGPU canvas blank or transparent. On shows the GPU canvas directly (smoother, no readback).
        If a preview stays empty or shows old window contents, turn it off again.
        {pendingReload ? ' Takes effect after a page reload.' : ''}
      </p>
    </>
  );
}

export function PerformanceSettings() {
  const {
    gpuPowerPreference,
    setGpuPowerPreference,
    flockTimelineThumbnails,
    setFlockTimelineThumbnails,
  } = useSettingsStore();

  return (
    <div className="settings-category-content">
      <h2>{t('Performance')}</h2>
      <ScrubCacheSettings />

      <div className="settings-group">
        <div className="settings-group-title">{t('GPU')}</div>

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
        {prefersSoftwareTimelineCanvas() && <LinuxPreviewPresentSetting />}
      </div>

      <div className="settings-group">
        <div className="settings-group-title">{t('Timeline')}</div>

        <label className="settings-row">
          <span className="settings-label">{t('Simulated Flock thumbnails')}</span>
          <input
            type="checkbox"
            checked={flockTimelineThumbnails}
            onChange={(event) => setFlockTimelineThumbnails(event.target.checked)}
            className="settings-checkbox"
          />
        </label>
        <p className="settings-hint">
          {t('Off by default: the filmstrip re-simulates the swarm on the CPU in the editor thread, which stalls heavy scenes such as fluid sculptures. Clips show their icon instead.')}
        </p>
      </div>
    </div>
  );
}
