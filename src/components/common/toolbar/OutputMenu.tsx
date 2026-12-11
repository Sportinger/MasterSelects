import type { ToolbarMenuController } from './menuTypes';
import { t } from '../../../i18n';

interface OutputMenuProps extends ToolbarMenuController {
  isEngineReady: boolean;
  outputTargets: { id: string; name: string }[];
  onNewOutput: () => void;
  onOpenOutputManager: () => void;
}

export function OutputMenu({
  isEngineReady,
  onMenuClick,
  onMenuHover,
  onNewOutput,
  onOpenOutputManager,
  openMenu,
  outputTargets,
}: OutputMenuProps) {
  return (
    <div className="menu-item">
      <button
        className={`menu-trigger ${openMenu === 'output' ? 'active' : ''}`}
        onClick={() => onMenuClick('output')}
        onMouseEnter={() => onMenuHover('output')}
      >
        {t('Output')}
      </button>
      {openMenu === 'output' && (
        <div className="menu-dropdown">
          <button className="menu-option" onClick={onNewOutput} disabled={!isEngineReady}>
            <span>{t('New Output Window')}</span>
          </button>
          <button className="menu-option" onClick={onOpenOutputManager}>
            <span>{t('Open Output Manager')}</span>
          </button>
          {outputTargets.length > 0 && (
            <>
              <div className="menu-separator" />
              <div className="menu-submenu">
                <span className="menu-label">{t('Active Outputs')}</span>
                {outputTargets.map((output) => (
                  <div key={output.id} className="menu-option">
                    <span>{output.name || t('Output {id}', { id: output.id })}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
