import { APP_VERSION } from '../../../version';
import type { LegalPage } from '../LegalDialog';
import type { ToolbarMenuController } from './menuTypes';
import { t } from '../../../i18n';

const COMMUNITY_LINKS = {
  discord: 'https://discord.com/invite/K8dApzG3XC',
  issue: 'https://github.com/Sportinger/MasterSelects/issues/new/choose',
  reddit: 'https://www.reddit.com/r/masterselects/',
} as const;

const DOCUMENTATION_URL = 'https://www.masterselects.com/docs/';

interface InfoMenuProps extends ToolbarMenuController {
  closeMenu: () => void;
  devChatUnreadCount: number;
  onOpenDevChat: () => void;
  onOpenLeaveNote: () => void;
  setShowLegalDialog: (page: LegalPage) => void;
}

export function InfoMenu({
  closeMenu,
  devChatUnreadCount,
  onMenuClick,
  onMenuHover,
  onOpenDevChat,
  onOpenLeaveNote,
  openMenu,
  setShowLegalDialog,
}: InfoMenuProps) {
  const hasUnreadDevChat = devChatUnreadCount > 0;

  const dispatchAndClose = (eventName: string) => {
    window.dispatchEvent(new CustomEvent(eventName));
    closeMenu();
  };

  const openDevChat = () => {
    closeMenu();
    onOpenDevChat();
  };

  const openLeaveNote = () => {
    closeMenu();
    onOpenLeaveNote();
  };

  const openLegalDialog = (page: LegalPage) => {
    setShowLegalDialog(page);
    closeMenu();
  };

  return (
    <div className="menu-item">
      <button
        className={`menu-trigger ${openMenu === 'info' ? 'active' : ''}`}
        onClick={() => onMenuClick('info')}
        onMouseEnter={() => onMenuHover('info')}
        title={hasUnreadDevChat ? t('New reply from the developer') : undefined}
        type="button"
      >
        {t('Info')}{hasUnreadDevChat ? ' +1' : ''}
      </button>
      {openMenu === 'info' && (
        <div className="menu-dropdown info-menu-dropdown" aria-label={t('Info menu')}>
          <div className="info-menu-version" aria-label={t('Version {version}', { version: APP_VERSION })}>
            <span>{t('Version')}</span>
            <span>v{APP_VERSION}</span>
          </div>
          <div className="menu-separator" />
          <a
            className="menu-option"
            href="/about/"
            onClick={closeMenu}
            rel="noopener noreferrer"
            role="menuitem"
            target="_blank"
          >
            <span>{t('About MasterSelects')}</span>
          </a>
          <a
            className="menu-option"
            href={DOCUMENTATION_URL}
            onClick={closeMenu}
            rel="noopener noreferrer"
            role="menuitem"
            target="_blank"
          >
            <span>{t('Documentation')}</span>
          </a>
          <div className="menu-item-with-submenu">
            <button className="menu-option" aria-haspopup="menu" type="button">
              <span>{t('Help')}</span>
            </button>
            <div className="menu-nested-submenu info-menu-nested-submenu" role="menu">
              <button className="menu-option" onClick={openDevChat} role="menuitem" type="button">
                <span>{t('Chat with dev')}</span>
                {hasUnreadDevChat && (
                  <span className="info-menu-unread-badge">
                    {t('{count} new', { count: devChatUnreadCount > 9 ? '9+' : devChatUnreadCount })}
                  </span>
                )}
              </button>
              <button className="menu-option" onClick={openLeaveNote} role="menuitem" type="button">
                <span>{t('Leave note')}</span>
              </button>
              <a
                className="menu-option"
                href={COMMUNITY_LINKS.issue}
                onClick={closeMenu}
                rel="noopener noreferrer"
                role="menuitem"
                target="_blank"
              >
                <span>{t('Write issue')}</span>
              </a>
            </div>
          </div>
          <div className="menu-item-with-submenu">
            <button className="menu-option" aria-haspopup="menu" type="button">
              <span>{t('Social')}</span>
            </button>
            <div className="menu-nested-submenu info-menu-nested-submenu" role="menu">
              <a
                className="menu-option"
                href={COMMUNITY_LINKS.discord}
                onClick={closeMenu}
                rel="noopener noreferrer"
                role="menuitem"
                target="_blank"
              >
                <span>{t('Discord')}</span>
              </a>
              <a
                className="menu-option"
                href={COMMUNITY_LINKS.reddit}
                onClick={closeMenu}
                rel="noopener noreferrer"
                role="menuitem"
                target="_blank"
              >
                <span>{t('Reddit')}</span>
              </a>
              <button className="menu-option" disabled role="menuitem" type="button">
                <span>{t('Insta')}</span>
              </button>
            </div>
          </div>
          <div className="menu-item-with-submenu">
            <button className="menu-option" aria-haspopup="menu" type="button">
              <span>{t('Tutorials')}</span>
            </button>
            <div className="menu-nested-submenu info-menu-nested-submenu" role="menu">
              <button
                className="menu-option"
                onClick={() => dispatchAndClose('start-tutorial')}
                role="menuitem"
                type="button"
              >
                <span>{t('Workspace Tour')}</span>
              </button>
              {/* The themed tutorials (Timeline Basics, Effects & Color, ...) open in App's campaign dialog. */}
              <button
                className="menu-option"
                onClick={() => dispatchAndClose('open-tutorial-campaigns')}
                role="menuitem"
                type="button"
              >
                <span>{t('All Tutorials...')}</span>
              </button>
            </div>
          </div>
          <div className="menu-item-with-submenu">
            <button className="menu-option" aria-haspopup="menu" type="button">
              <span>{t('Legal')}</span>
            </button>
            <div className="menu-nested-submenu info-menu-nested-submenu" role="menu">
              <a
                className="menu-option"
                href="/impressum"
                onClick={closeMenu}
                rel="noopener noreferrer"
                role="menuitem"
                target="_blank"
              >
                <span>{t('Imprint')}</span>
              </a>
              <a
                className="menu-option"
                href="/datenschutz"
                onClick={closeMenu}
                rel="noopener noreferrer"
                role="menuitem"
                target="_blank"
              >
                <span>{t('Privacy Policy')}</span>
              </a>
              <a
                className="menu-option"
                href="/agb"
                onClick={closeMenu}
                rel="noopener noreferrer"
                role="menuitem"
                target="_blank"
              >
                <span>{t('Terms')}</span>
              </a>
              <a
                className="menu-option"
                href="/widerruf"
                onClick={closeMenu}
                rel="noopener noreferrer"
                role="menuitem"
                target="_blank"
              >
                <span>{t('Withdrawal')}</span>
              </a>
              <a
                className="menu-option"
                href="/kuendigen"
                onClick={closeMenu}
                rel="noopener noreferrer"
                role="menuitem"
                target="_blank"
              >
                <span>{t('Cancel contracts here')}</span>
              </a>
              <button
                className="menu-option"
                onClick={() => openLegalDialog('contact')}
                role="menuitem"
                type="button"
              >
                <span>{t('Contact')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
