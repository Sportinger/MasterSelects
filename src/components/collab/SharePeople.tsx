import { IconUsers } from '@tabler/icons-react';
import type { CSSProperties } from 'react';
import type { CollabMember, CollabRole } from '../../collab/protocol';
import { ROLE_LABELS } from '../../stores/collabStore';
import { t } from '../../i18n';
import { roleLabel } from './collabLabels';

const ROLES = Object.keys(ROLE_LABELS) as CollabRole[];

interface SharePeopleProps {
  members: CollabMember[];
  online: Set<string>;
  me: string | null;
  /** This person manages the room and it is online: access can be changed here. */
  manages: boolean;
  guestsEdit: boolean;
  onRole: (memberId: string, role: CollabRole | null) => void;
}

/** What a guest may get: they never manage, and edit only where the server lets guests edit. */
function rolesFor(person: CollabMember, guestsEdit: boolean): CollabRole[] {
  return ROLES.filter(option =>
    !person.guest || option === person.role || option === 'view' || option === 'comment' || (option === 'edit' && guestsEdit));
}

/** Everyone in the project, who is here now, and their access. */
export function SharePeople({ members, online, me, manages, guestsEdit, onRole }: SharePeopleProps) {
  return (
    <section className="ms-menu-glass ms-share-people" aria-label={t('People')}>
      <div className="ms-share-section-head">
        <IconUsers size={18} stroke={1.8} aria-hidden="true" />
        <strong>{t('People')}</strong>
        <span className="ms-menu-pill">{t('{count} here now', { count: members.filter(person => online.has(person.memberId)).length })}</span>
      </div>
      <ul className="ms-share-people-list">
        {members.map(person => {
          const here = online.has(person.memberId);
          return (
            <li key={person.memberId}>
              <span className="ms-share-avatar" style={{ '--person': person.color ?? 'var(--accent)' } as CSSProperties} aria-hidden="true">
                {person.name.trim().charAt(0).toUpperCase() || '?'}
                <span className="collab-dot" data-online={here} />
              </span>
              <span className="collab-name">
                {person.name}
                {person.memberId === me && <> {t('(you)')}</>}
                {person.guest && <> · {t('guest')}</>}
                <small>{here ? t('Here now') : t('Away')}</small>
              </span>
              {manages && person.memberId !== me ? (
                <select
                  className="ms-share-select"
                  aria-label={t('Access of {name}', { name: person.name })}
                  value={person.role}
                  onChange={event => {
                    const next = event.target.value;
                    onRole(person.memberId, next === 'remove' ? null : (next as CollabRole));
                  }}
                >
                  {rolesFor(person, guestsEdit).map(option => (
                    <option key={option} value={option}>
                      {roleLabel(option)}
                    </option>
                  ))}
                  <option value="remove">{t('Remove')}</option>
                </select>
              ) : (
                <span className="ms-menu-pill">{roleLabel(person.role)}</span>
              )}
            </li>
          );
        })}
      </ul>
      {manages && members.length > 1 && (
        <p className="ms-menu-note">{t('Removing someone or lowering their access also ends the open links that would let them back in.')}</p>
      )}
    </section>
  );
}
