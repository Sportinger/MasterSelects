import { t } from '../../../i18n';
import { getShortcutRegistry } from '../../../services/shortcutRegistry';
import { getActiveRepositorySession } from '../../../services/project/repository/lifecycle/editorRepositoryLifecycle';
import { useTimelineStore } from '../../../stores/timeline';
import { copySelection, deleteSelection, unlockedClips } from './timelineMenuActions';
import type { ToolbarMenuController } from './menuTypes';

export interface EditHistory {
  canUndo: boolean;
  canRedo: boolean;
  applyHistoryOperation: (operation: 'undo' | 'redo') => void;
}

interface EditCommandsProps {
  history: EditHistory;
  closeMenu: () => void;
  onOpenSettings: () => void;
}

// Subscribe to the playhead only while the menu is open.
function EditCommands({ history, closeMenu, onOpenSettings }: EditCommandsProps) {
  const clips = useTimelineStore(s => s.clips);
  const tracks = useTimelineStore(s => s.tracks);
  const selected = useTimelineStore(s => s.selectedClipIds);
  const keys = useTimelineStore(s => s.selectedKeyframeIds.size);
  const time = useTimelineStore(s => s.playheadPosition);
  const canPaste = useTimelineStore(s => Boolean(s.clipboardData?.length || s.clipboardKeyframes?.length));
  const readOnly = getActiveRepositorySession()?.opening.writable === false;
  const registry = getShortcutRegistry();
  const editable = unlockedClips({ clips, tracks });
  const selectedEditable = editable.filter(clip => selected.has(clip.id));
  const canEdit = !readOnly && selectedEditable.length > 0 && selectedEditable.length === selected.size;
  const canSplit = editable.some(clip => time > clip.startTime && time < clip.startTime + clip.duration);
  const timeline = useTimelineStore.getState;

  function item(label: string, run: () => void, enabled = true, shortcut = '') {
    return (
      <button className="menu-option" disabled={!enabled} onClick={() => {
        closeMenu();
        run();
      }}>
        <span>{label}</span>
        {shortcut && <span className="shortcut">{shortcut}</span>}
      </button>
    );
  }

  return (
    <div className="menu-dropdown">
      {item(t('Undo'), () => history.applyHistoryOperation('undo'), history.canUndo && !readOnly, registry.getLabel('history.undo'))}
      {item(t('Redo'), () => history.applyHistoryOperation('redo'), history.canRedo && !readOnly, registry.getLabel('history.redo'))}
      <div className="menu-separator" />
      {item(t('Cut'), () => deleteSelection(timeline, true), canEdit && !keys)}
      {item(t('Copy'), () => copySelection(timeline()), Boolean(selected.size || keys), registry.getLabel('edit.copy'))}
      {item(t('Paste'), () => timeline().pasteKeyframes(), canPaste && !readOnly, registry.getLabel('edit.paste'))}
      {item(t('Delete'), () => deleteSelection(timeline), canEdit || (!readOnly && keys > 0), registry.getLabel('edit.delete'))}
      <div className="menu-separator" />
      {item(t('Select All Clips'), () => {
        const state = timeline();
        state.deselectAllKeyframes();
        state.selectClips(unlockedClips(state).map(clip => clip.id));
      }, editable.length > 0)}
      {item(t('Split at Playhead'), () => timeline().splitClipAtPlayhead(), canSplit && !readOnly, registry.getLabel('edit.splitAtPlayhead'))}
      {item(t('Ripple Delete'), () => timeline().rippleDeleteSelection(), canEdit && !keys, registry.getLabel('edit.rippleDelete'))}
      <div className="menu-separator" />
      {item(t('Settings...'), onOpenSettings)}
    </div>
  );
}

export function EditMenu({ onMenuClick, onMenuHover, openMenu, ...commands }: ToolbarMenuController & EditCommandsProps) {
  return (
    <div className="menu-item">
      <button
        className={openMenu === 'edit' ? 'menu-trigger active' : 'menu-trigger'}
        onClick={() => onMenuClick('edit')}
        onMouseEnter={() => onMenuHover('edit')}
      >
        {t('Edit')}
      </button>
      {openMenu === 'edit' && <EditCommands {...commands} />}
    </div>
  );
}
