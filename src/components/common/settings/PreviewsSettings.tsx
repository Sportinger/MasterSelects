import { useSettingsStore, type PreviewQuality } from '../../../stores/settingsStore';
import { t } from '../../../i18n';

export function PreviewsSettings() {
  const { previewQuality, setPreviewQuality } = useSettingsStore();

  return (
    <div className="settings-category-content">
      <h2>{t('Previews')}</h2>

      <div className="settings-group">
        <div className="settings-group-title">{t('Quality')}</div>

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
      </div>

      <div className="settings-group">
        <div className="settings-group-title">{t('Transparency')}</div>
        <p className="settings-hint">{t('Transparency grid is now per-tab. Toggle it using the checkerboard button in each preview panel.')}</p>
      </div>
    </div>
  );
}
