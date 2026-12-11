import {
  sourceVerificationPercent,
  type SourceVerificationStatus,
} from '../../../services/project/repository/artifacts/sourceVerificationStatus';
import { t, plural, formatNumber } from '../../../i18n';

const gigabytes = (bytes: number) => `${formatNumber(bytes / 1e9, { maximumFractionDigits: 1 })} GB`;

export interface ToolbarActivityLine { label: string; detail: string; percent?: number }

/** What is still loading or being checked, most user-visible first (an empty list hides the indicator). */
export function describeToolbarActivity(input: {
  connecting: boolean;
  decoders: number;
  thumbnails: number;
  verification: SourceVerificationStatus | null;
}): ToolbarActivityLine[] {
  const lines: ToolbarActivityLine[] = [];
  if (input.connecting) lines.push({ label: t('Connecting media…'), detail: t('Opening the media files of this composition.') });
  if (input.decoders > 0) {
    lines.push({ label: t('Loading media…'), detail: plural(input.decoders, 'Starting playback for {number} source; the preview fills in when they are ready.',
      'Starting playback for {number} sources; the preview fills in when they are ready.', { number: formatNumber(input.decoders) }) });
  }
  if (input.thumbnails > 0) {
    lines.push({ label: t('Building thumbnails…'), detail: plural(input.thumbnails, 'Thumbnails for {number} clip source.', 'Thumbnails for {number} clip sources.', { number: formatNumber(input.thumbnails) }) });
  }
  if (input.verification) {
    const percent = sourceVerificationPercent(input.verification);
    lines.push({
      label: t('Verifying media {percent} %', { percent }),
      percent,
      detail: plural(input.verification.files,
        'Checking {number} original file byte for byte ({done} of {total}), once per file, so the project can later prove that its originals did not change.',
        'Checking {number} original files byte for byte ({done} of {total}), once per file, so the project can later prove that its originals did not change.',
        { number: formatNumber(input.verification.files), done: gigabytes(input.verification.bytesDone), total: gigabytes(input.verification.bytesTotal) }),
    });
  }
  return lines;
}

