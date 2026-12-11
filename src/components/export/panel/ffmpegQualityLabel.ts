import { t } from '../../../i18n';

/** MJPEG quality value with its rating; lower values mean higher quality. */
export function ffmpegQualityLabel(quality: number): string {
  if (quality <= 5) return t('{value} (High)', { value: quality });
  if (quality <= 10) return t('{value} (Good)', { value: quality });
  if (quality <= 20) return t('{value} (Med)', { value: quality });
  return t('{value} (Low)', { value: quality });
}
