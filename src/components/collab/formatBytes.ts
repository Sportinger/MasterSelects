const MB = 1024 * 1024;
/** Short sizes for people: 640 KB, 3.2 MB, 340 MB, 1.4 GB. */
export function formatBytes(bytes: number): string {
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1000 * MB) return `${bytes < 10 * MB ? (bytes / MB).toFixed(1) : Math.round(bytes / MB)} MB`;
  return `${(bytes / MB / 1024).toFixed(1)} GB`;
}
