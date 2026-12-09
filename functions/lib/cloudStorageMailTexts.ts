/**
 * The mails to the paying person about cloud storage, in one place to read and change (Roman decides the wording;
 * proposal of 2026-12-09). Sent by functions/lib/cloudEnforcement.ts only while the part `mail` of CLOUD_ENFORCE is on.
 *
 * Every text says only what really happens on this server: the sentences about read-only and deletion appear only
 * while those steps are switched on (`lock`, `delete`). Placeholders come from `CloudMailFacts`.
 */

export type CloudMailKind = 'warning' | 'payment-failed' | 'read-only' | 'deletion-30' | 'deletion-7' | 'deletion-1' | 'deleted';

export interface CloudMailFacts {
  /** The server cannot read the project name (it is encrypted), so the room is named by the start of its id. */
  project: string;
  creditsPerMonth: number;
  balance: number;
  /** Days the balance lasts (warning). */
  daysLeft: number;
  /** Dates as "14 January 2027". */
  unpaidSince: string | null;
  readOnlyOn: string | null;
  deleteOn: string | null;
  /** Days until the deletion (deletion notices). */
  daysToDeletion: number;
  link: string;
  /** Which steps this server enforces. */
  locks: boolean;
  deletes: boolean;
}

export interface CloudMail { subject: string; text: string }

const lines = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join('\n\n');
const signature = 'MasterSelects';

export function cloudMailText(kind: CloudMailKind, facts: CloudMailFacts): CloudMail {
  const f = facts;
  const afterFailure = f.locks
    ? 'If you do nothing, the project keeps working for 30 days after the next charge fails. After that it becomes read-only' +
      `${f.deletes ? ', and later the cloud copy is deleted' : ''}. We will write to you before each step.`
    : 'If a charge fails, the project keeps working while we try again every day.';
  switch (kind) {
    case 'warning':
      return {
        subject: `Your credits for the cloud copy of ${f.project} run out soon`,
        text: lines(
          `Your MasterSelects credits will run out in about ${f.daysLeft} days. ${f.project} is kept in the cloud for ` +
            `${f.creditsPerMonth} credits a month, and you currently have ${f.balance} credits.`,
          `To keep it in the cloud, add credits: ${f.link}`,
          afterFailure,
          signature,
        ),
      };
    case 'payment-failed':
      return {
        subject: `We could not charge the cloud copy of ${f.project}`,
        text: lines(
          `This month's ${f.creditsPerMonth} credits for keeping ${f.project} in the cloud could not be charged: your balance is ${f.balance} credits.`,
          f.locks && f.readOnlyOn
            ? `Everything keeps working until ${f.readOnlyOn}. Add credits before then and we charge this month automatically: ${f.link}`
            : `Everything keeps working. Add credits and we charge this month automatically: ${f.link}`,
          f.locks && f.readOnlyOn && `After ${f.readOnlyOn} the project becomes read-only in the cloud. Your own copy on your devices is not affected.`,
          'Months that stayed unpaid are not charged afterwards.',
          signature,
        ),
      };
    case 'read-only':
      return {
        subject: `${f.project} is now read-only in the cloud`,
        text: lines(
          `The cloud copy of ${f.project} has not been paid since ${f.unpaidSince}, so it is now read-only: everyone can still open it, but no new changes are stored in the cloud.`,
          'You can keep editing between your devices: open the project, go to People in this project, and choose "Back to the devices".',
          `Add credits to unlock it: ${f.link}.${f.deletes && f.deleteOn ? ` If it stays unpaid, the cloud copy is deleted on ${f.deleteOn}.` : ''}`,
          signature,
        ),
      };
    case 'deletion-30':
    case 'deletion-7':
    case 'deletion-1':
      return {
        subject: `The cloud copy of ${f.project} will be deleted in ${f.daysToDeletion === 1 ? '1 day' : `${f.daysToDeletion} days`}`,
        text: lines(
          `The cloud copy of ${f.project} will be deleted on ${f.deleteOn} because it has not been paid since ${f.unpaidSince}.`,
          'Copies on devices that opened the project are not deleted. To be safe, open the project once on the device you want to keep it on.',
          `To keep the cloud copy, add credits before ${f.deleteOn}: ${f.link}`,
          signature,
        ),
      };
    case 'deleted':
      return {
        subject: `The cloud copy of ${f.project} was deleted`,
        text: lines(
          `We deleted the cloud copy of ${f.project} on ${f.deleteOn}, because it had not been paid since ${f.unpaidSince}.`,
          'The project itself is not lost if a device of yours or of another member opened it: it is still there and can be shared and kept in the cloud again at any time.',
          'No further credits will be charged for it.',
          signature,
        ),
      };
  }
}

/** The one line the operator (Roman) gets on Telegram before and after a deletion. No names, no content. */
export function operatorText(
  kind: 'upcoming' | 'deleted' | 'limit' | 'leftover' | 'leftover-deleted',
  facts: { target: string; room: string; size: string; unpaidSince: string; deleteOn: string; daysLeft: number },
): string {
  const where = facts.target === 'production' ? '' : ` (${facts.target})`;
  if (kind === 'leftover')
    return (
      `Cloud storage${where}: room ${facts.room} was switched off on ${facts.unpaidSince} and still keeps the project in the cloud; ` +
      `it is removed on ${facts.deleteOn} or later. To keep it: POST /api/admin/cloud-storage {"action":"hold","roomId":"${facts.room}"}.`
    );
  if (kind === 'leftover-deleted') return `Cloud storage${where}: the project left in switched-off room ${facts.room} was removed.`;
  if (kind === 'limit') return `Cloud storage${where}: more rooms are due for deletion than one run may delete; the rest waits for the next run.`;
  return kind === 'upcoming'
    ? `Cloud storage${where}: room ${facts.room} (${facts.size}) unpaid since ${facts.unpaidSince}, deletion on ${facts.deleteOn} ` +
      `(${facts.daysLeft} days). To keep it: POST /api/admin/cloud-storage {"action":"hold","roomId":"${facts.room}"}.`
    : `Cloud storage${where}: room ${facts.room} (${facts.size}) was deleted (unpaid since ${facts.unpaidSince}).`;
}
