import { useState } from 'react';
import { useCollabStore, type MediaTransfer } from '../../stores/collabStore';
import { useMediaStore } from '../../stores/mediaStore';
import { pauseDownloads } from '../../services/collab/media/downloadPause';
import { formatBytes } from './formatBytes';
import { t } from '../../i18n';

const sum = (transfers: MediaTransfer[]): number => transfers.reduce((total, { perSecond }) => total + perSecond, 0);
const speed = (bytes: number): string => (bytes < 1024 ? t('waiting') : `${formatBytes(bytes)}/s`);
const progress = ({ done, total }: MediaTransfer): string =>
  total
    ? t('{percent} % · {done} of {total}', { percent: Math.min(100, Math.floor((done / total) * 100)), done: formatBytes(done), total: formatBytes(total) })
    : formatBytes(done);
/** The kind of a transfer, as the list below a file says it. */
const KINDS: Record<MediaTransfer['kind'], string> = {
  preview: t('preview'),
  original: t('original'),
  export: t('export'),
  data: t('data'),
};

/** What shared media is on its way, how far and how fast. Part of the editor's status card; nothing while nothing moves. */
export function MediaTransfers() {
  const transfers = useCollabStore(state => state.transfers),
    room = useCollabStore(state => state.room),
    files = useMediaStore(state => state.files);
  const [open, setOpen] = useState(false);
  if (!transfers.length) return null;
  const nameOf = ({ kind, media }: MediaTransfer): string =>
    files.find(file => file.id === media)?.name ??
    (kind === 'export' ? t('Exported video') : kind === 'data' ? t('Project data') : t('Media'));
  const personOf = ({ device }: MediaTransfer): string | undefined =>
    room?.members.find(member => member.memberId === room.peers.find(peer => peer.deviceId === device)?.memberId)?.name;
  const lines = (['in', 'out'] as const)
    .map(direction => ({ direction, moving: transfers.filter(transfer => transfer.direction === direction) }))
    .filter(({ moving }) => moving.length);
  return (
    <div className="media-transfers" data-testid="media-transfers">
      <button
        type="button"
        aria-expanded={open}
        title={open ? t('Hide the files') : t('Show the files')}
        onPointerUp={event => event.currentTarget.blur()}
        onClick={() => setOpen(!open)}
      >
        {lines.map(({ direction, moving }) => (
          <span key={direction} className="media-transfers-line">
            <span className="media-transfers-name">
              {direction === 'in' ? '↓' : '↑'}{' '}
              {direction === 'in'
                ? moving.length === 1 ? t('Loading {name}', { name: nameOf(moving[0]!) }) : t('Loading {count} files', { count: moving.length })
                : moving.length === 1 ? t('Sending {name}', { name: nameOf(moving[0]!) }) : t('Sending {count} files', { count: moving.length })}
            </span>
            <span>
              {moving.length === 1 && moving[0]!.total
                ? `${Math.min(100, Math.floor((moving[0]!.done / moving[0]!.total) * 100))} % · `
                : ''}
              {speed(sum(moving))}
            </span>
          </span>
        ))}
      </button>
      {open && (
        <ul>
          {transfers.map(transfer => (
            <li key={transfer.id}>
              <span className="media-transfers-line">
                <span className="media-transfers-name">
                  {transfer.direction === 'in' ? '↓' : '↑'} {nameOf(transfer)}
                </span>
                <span>{speed(transfer.perSecond)}</span>
              </span>
              <small>
                {[
                  transfer.media && KINDS[transfer.kind],
                  progress(transfer),
                  personOf(transfer) &&
                    (transfer.direction === 'in' ? t('from {name}', { name: personOf(transfer)! }) : t('to {name}', { name: personOf(transfer)! })),
                  transfer.relayed ? t('relay') : t('direct'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </li>
          ))}
        </ul>
      )}
      {open && lines.some(({ direction }) => direction === 'in') && (
        <div className="cloud-transfers-actions">
          <button type="button" onPointerUp={event => event.currentTarget.blur()} onClick={() => pauseDownloads(true)}>
            {t('Pause downloading')}
          </button>
        </div>
      )}
    </div>
  );
}
