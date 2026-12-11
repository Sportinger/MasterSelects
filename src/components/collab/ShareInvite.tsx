import { IconCopy, IconLink } from '@tabler/icons-react';
import type { CollabRole } from '../../collab/protocol';
import { InviteCode } from './InviteCode';
import { msg, t } from '../../i18n';
import { roleLabel } from './collabLabels';

const STEPS = [msg('Choose access'), msg('Copy link'), msg('Send it')];

interface ShareInviteProps {
  roles: CollabRole[];
  role: CollabRole;
  onRole: (role: CollabRole) => void;
  link: string | null;
  copied: boolean;
  busy: boolean;
  /** The network room is closed: no link could be opened now. */
  closed: boolean;
  lan: boolean;
  guests: boolean;
  onInvite: () => void;
}

/** What the chosen access means for the person who opens the link. */
function accessNote({ role, lan, guests }: Pick<ShareInviteProps, 'role' | 'lan' | 'guests'>): string {
  if (role === 'view' || role === 'comment') return t('Opens a page with your live preview and the comments. Works without an account.');
  if (lan) return t('For devices in this network. Works without an account.');
  if (!guests) return t('Needs a MasterSelects account.');
  return role === 'manage' ? t('Managing needs an account; without one people can edit.') : t('Works without an account: anyone with the link can edit.');
}

/** Invite in three steps: choose the access, copy the link, send it. */
export function ShareInvite(props: ShareInviteProps) {
  const { roles, role, onRole, link, copied, busy, closed, lan, onInvite } = props;
  const step = link ? 2 : 0;
  return (
    <section className="ms-menu-glass is-blue ms-share-invite" aria-label={t('Invite')}>
      <div className="ms-share-section-head">
        <IconLink size={18} stroke={1.8} aria-hidden="true" />
        <strong>{t('Invite')}</strong>
      </div>
      <ol className="ms-menu-steps" aria-label={t('Invitation steps')}>
        {STEPS.map((label, index) => (
          <li key={label} aria-current={index === step ? 'step' : undefined}>
            {index + 1} {t(label)}
          </li>
        ))}
      </ol>
      <div className="ms-share-access" role="radiogroup" aria-label={t('Access for the invitation')}>
        {roles.map(option => (
          <label key={option} className="ms-share-choice" data-checked={option === role}>
            <input
              type="radio"
              name="ms-share-access"
              value={option}
              checked={option === role}
              onChange={() => onRole(option)}
            />
            {roleLabel(option)}
          </label>
        ))}
      </div>
      <p className="ms-menu-note">{accessNote(props)}</p>
      <div className="ms-menu-row is-stacking">
        {link && (
          <input
            className="ms-menu-field"
            readOnly
            value={link}
            aria-label={t('Invitation link')}
            onFocus={event => event.target.select()}
          />
        )}
        <button
          type="button"
          data-autofocus
          className={link ? 'ms-menu-secondary' : 'ms-menu-primary'}
          disabled={busy || closed}
          onClick={event => {
            if (event.detail > 0) event.currentTarget.blur();
            onInvite();
          }}
        >
          <IconCopy size={16} stroke={1.9} aria-hidden="true" />
          {link ? t('New link') : t('Copy link')}
        </button>
      </div>
      {link && lan && <InviteCode link={link} />}
      {link && (
        <p className="ms-menu-note" role="status">
          {copied ? t('Copied. Send it by message or email. Works for 30 days.') : t('Send it by message or email. Works for 30 days.')}
        </p>
      )}
    </section>
  );
}
