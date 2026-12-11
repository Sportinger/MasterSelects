import { formatNumber } from '../../i18n';

const MB = 1024 * 1024;
const number = (value: number, digits = 0): string =>
  formatNumber(value, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
/** Short sizes for people: 640 KB, 3.2 MB, 340 MB, 1.4 GB, with the decimal mark of the interface language. */
export function formatBytes(bytes: number): string {
  if (bytes < MB) return `${number(Math.max(1, Math.round(bytes / 1024)))} KB`;
  if (bytes < 1000 * MB) return `${bytes < 10 * MB ? number(bytes / MB, 1) : number(Math.round(bytes / MB))} MB`;
  return `${number(bytes / MB / 1024, 1)} GB`;
}
