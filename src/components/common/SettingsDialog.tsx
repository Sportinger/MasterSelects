// Settings Dialog - After Effects style preferences with sidebar navigation

import { useState, useCallback, useEffect, useRef } from 'react';
import { useSettingsStore, type SettingsCategoryId } from '../../stores/settingsStore';
import { useDraggableDialog } from './settings/useDraggableDialog';
import { AppearanceSettings } from './settings/AppearanceSettings';
import { AudioSettings } from './settings/AudioSettings';
import { GeneralSettings } from './settings/GeneralSettings';
import { ImportSettings } from './settings/ImportSettings';
import { MidiSettings } from './settings/MidiSettings';
import { TranscriptionSettings } from './settings/TranscriptionSettings';
import { IntegrationCredentialsSettings } from './settings/IntegrationCredentialsSettings';
import { NativeHelperSettings } from './settings/NativeHelperSettings';
import { ShortcutsSettings } from './settings/ShortcutsSettings';
import './settings/SettingsDialog.css';
import { t } from '../../i18n';

interface SettingsDialogProps {
  onClose: () => void;
}

interface CategoryConfig {
  id: SettingsCategoryId;
  label: string;
  icon: string;
}

const categories: CategoryConfig[] = [
  { id: 'general', label: t('General'), icon: '\u2699' },
  { id: 'import', label: t('Import'), icon: '\uD83D\uDCC1' },
  { id: 'midi', label: t('MIDI'), icon: '\u266B' },
  { id: 'shortcuts', label: t('Shortcuts'), icon: '\u2328' },
  { id: 'appearance', label: t('Appearance'), icon: '\uD83C\uDFA8' },
  { id: 'audio', label: t('Audio'), icon: '\uD83D\uDD0A' },
  { id: 'transcription', label: t('Transcription'), icon: '\uD83C\uDFA4' },
  { id: 'nativeHelper', label: t('Native Helper'), icon: '\u26A1' },
  { id: 'integrations', label: t('Integrations'), icon: '\uD83D\uDD11' },
];

export function SettingsDialog({ onClose }: SettingsDialogProps) {
  const settingsInitialCategory = useSettingsStore((s) => s.settingsInitialCategory);
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>(settingsInitialCategory ?? 'general');
  const dialogRef = useRef<HTMLDivElement>(null);
  const { position, isDragging, handleMouseDown } = useDraggableDialog(dialogRef);

  const youtubeApiKey = useSettingsStore((state) => state.youtubeApiKey);
  const setYouTubeApiKey = useSettingsStore((state) => state.setYouTubeApiKey);
  const [localYouTubeApiKey, setLocalYouTubeApiKey] = useState(youtubeApiKey);

  const handleSave = useCallback(() => {
    setYouTubeApiKey(localYouTubeApiKey);
    onClose();
  }, [localYouTubeApiKey, setYouTubeApiKey, onClose]);

  // Escape closes like Cancel. A control inside that handles Escape itself (an open menu, the shortcut recorder)
  // marks or stops the event, and only that control closes.
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  // Keyboard users start inside the dialog; the frame itself shows no focus ring (SettingsDialog.css).
  useEffect(() => { dialogRef.current?.focus({ preventScroll: true }); }, []);

  const renderCategoryContent = () => {
    switch (activeCategory) {
      case 'general': return <GeneralSettings />;
      case 'import': return <ImportSettings />;
      case 'midi': return <MidiSettings />;
      case 'shortcuts': return <ShortcutsSettings />;
      case 'appearance': return <AppearanceSettings />;
      case 'audio': return <AudioSettings />;
      case 'transcription': return <TranscriptionSettings />;
      case 'nativeHelper': return <NativeHelperSettings />;
      case 'integrations': return (
        <IntegrationCredentialsSettings
          youtubeApiKey={localYouTubeApiKey}
          onYouTubeApiKeyChange={setLocalYouTubeApiKey}
        />
      );
      default: return null;
    }
  };

  return (
    <div className="settings-container">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        tabIndex={-1}
        className={`settings-dialog ${isDragging ? 'dragging' : ''}`}
        style={{
          left: position.x,
          top: position.y,
        }}
      >
        {/* Header - Draggable */}
        <div
          className="settings-header"
          onMouseDown={handleMouseDown}
        >
          <h1 id="settings-dialog-title">{t('Preferences')}</h1>
          <button className="settings-close" aria-label={t('Close')} onClick={onClose} onMouseDown={(e) => e.stopPropagation()}>{'\u00D7'}</button>
        </div>

        {/* Main content with sidebar */}
        <div className="settings-main">
          {/* Sidebar */}
          <div className="settings-sidebar">
            {categories.map((cat) => (
              <button
                key={cat.id}
                className={`sidebar-item ${activeCategory === cat.id ? 'active' : ''}`}
                onClick={() => setActiveCategory(cat.id)}
              >
                <span className="sidebar-icon">{cat.icon}</span>
                <span className="sidebar-label">{cat.label}</span>
              </button>
            ))}
          </div>

          {/* Content */}
          <div className="settings-content">
            {renderCategoryContent()}
          </div>
        </div>

        {/* Footer */}
        <div className="settings-footer">
          <button className="btn-cancel" onClick={onClose}>{t('Cancel')}</button>
          <button className="btn-save" onClick={handleSave}>{t('OK')}</button>
        </div>
      </div>
    </div>
  );
}
