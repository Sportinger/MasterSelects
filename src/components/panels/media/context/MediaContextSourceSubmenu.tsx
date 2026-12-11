import type { MediaFile } from '../../../../stores/mediaStore';
import { useMediaStore } from '../../../../stores/mediaStore';
import type { MediaSourceSelection } from '../../../../types/mediaMetadata';
import { addLinkedMediaSourceFile, selectMediaSource } from '../../../../services/project/linkedMediaSources';
import { requestRelinkDialog } from '../../../../services/project/relinkDialogRuntime';
import { handleSubmenuHover, handleSubmenuLeave } from '../submenuPosition';
import { t } from '../../../../i18n';

interface MediaContextSourceSubmenuProps {
  mediaFile: MediaFile;
  onClose: () => void;
}

export function MediaContextSourceSubmenu({ mediaFile, onClose }: MediaContextSourceSubmenuProps) {
  const proxyEnabled = useMediaStore((state) => state.proxyEnabled);
  const setProxyEnabled = useMediaStore((state) => state.setProxyEnabled);
  const selection = mediaFile.sourceSelection ?? { mode: 'auto' as const };

  const choose = async (next: MediaSourceSelection) => {
    const selected = await selectMediaSource(mediaFile.id, next);
    onClose();
    if (!selected && next.mode === 'linked') requestRelinkDialog();
  };

  const linkProxyFile = async () => {
    onClose();
    const picker = (window as unknown as { showOpenFilePicker?: (options?: object) => Promise<FileSystemFileHandle[]> }).showOpenFilePicker;
    if (!picker) return;
    try {
      const [handle] = await picker({ multiple: false, types: [{ description: t('Video'), accept: { 'video/*': ['.mp4', '.mov', '.m4v', '.mkv', '.webm'] } }] });
      if (handle) await addLinkedMediaSourceFile(mediaFile.id, await handle.getFile(), handle);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
    }
  };

  return (
    <div
      className="context-menu-item has-submenu"
      onMouseEnter={handleSubmenuHover}
      onMouseLeave={handleSubmenuLeave}
    >
      <span>{t('Media Source')}</span>
      <span className="submenu-arrow">&#9654;</span>
      <div className="context-submenu">
        <div className="context-menu-item" onClick={() => { void choose({ mode: 'auto' }); }}>
          <span className={`view-check ${selection.mode === 'auto' ? 'checked' : ''}`}>✓</span>
          {t('Auto')}
        </div>
        <div className="context-menu-item" onClick={() => { void choose({ mode: 'original' }); }}>
          <span className={`view-check ${selection.mode === 'original' ? 'checked' : ''}`}>✓</span>
          {t('Original · {name}', { name: mediaFile.name })}
        </div>
        {(mediaFile.linkedSources ?? []).map((source) => (
          <div
            key={source.id}
            className="context-menu-item"
            onClick={() => { void choose({ mode: 'linked', sourceId: source.id }); }}
          >
            <span className={`view-check ${selection.mode === 'linked' && selection.sourceId === source.id ? 'checked' : ''}`}>✓</span>
            {source.role === 'proxy' ? t('Linked Proxy · {name}', { name: source.name }) : t('Linked Source · {name}', { name: source.name })}
          </div>
        ))}
        <div className="context-menu-item" onClick={() => { void linkProxyFile(); }}>
          {t('Link proxy file…')}
        </div>
        <div className="context-menu-separator" />
        <div
          className="context-menu-item"
          onClick={() => {
            void setProxyEnabled(!proxyEnabled);
            onClose();
          }}
        >
          <span className={`view-check ${proxyEnabled ? 'checked' : ''}`}>✓</span>
          {t('Use MS Proxies')}
        </div>
      </div>
    </div>
  );
}
