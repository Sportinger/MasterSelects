import { CLOUD_STORAGE_SOURCE, monthKey } from './cloudStorage';
import type { AppD1Database } from './env';
import type { CloudUsage } from '../../src/collab/cloudView';

const previousMonth = (now: Date): string => monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15)));

/** Adds bytes to this month's traffic of a room. Never throws: a database without migration 0034 just counts nothing. */
export async function countCloudTraffic(db: AppD1Database, roomId: string, now: Date, up: number, down: number): Promise<void> {
  if (!(up > 0 || down > 0)) return;
  await db
    .prepare(
      `INSERT INTO cloud_media_traffic (room_id, month, up_bytes, down_bytes) VALUES (?, ?, ?, ?)
       ON CONFLICT (room_id, month) DO UPDATE SET up_bytes = up_bytes + excluded.up_bytes, down_bytes = down_bytes + excluded.down_bytes`,
    )
    .bind(roomId, monthKey(now), Math.max(0, Math.floor(up)), Math.max(0, Math.floor(down)))
    .run()
    .catch(error => console.error('Cloud media: traffic not counted (migration 0034?)', roomId, error));
}

async function creditsOf(db: AppD1Database, roomId: string, month: string): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COALESCE(-SUM(amount), 0) AS credits FROM credit_ledger
       WHERE source = ? AND (source_id = ? OR source_id LIKE ?)`,
    )
    .bind(CLOUD_STORAGE_SOURCE, `${roomId}:${month}`, `${roomId}:${month}:%`)
    .first<{ credits: number }>();
  return Math.max(0, row?.credits ?? 0);
}

/** `measured`: the whole room with its media, as measureCloudBytes gives it. */
export async function readCloudUsage(db: AppD1Database, roomId: string, measured: number | null, now: Date): Promise<CloudUsage> {
  const kinds = await db
    .prepare(
      `SELECT kind, COALESCE(SUM(bytes), 0) AS bytes FROM cloud_media_objects
       WHERE room_id = ? AND completed_at IS NOT NULL GROUP BY kind`,
    )
    .bind(roomId)
    .all<{ kind: string; bytes: number }>()
    .then(result => result.results ?? [])
    .catch(() => []);
  const open = await db
    .prepare('SELECT COALESCE(SUM(bytes), 0) AS bytes FROM cloud_media_parts WHERE room_id = ?')
    .bind(roomId)
    .first<{ bytes: number }>()
    .then(row => row?.bytes ?? 0)
    .catch(() => 0);
  const originals = (kinds.find(row => row.kind === 'original')?.bytes ?? 0) + open;
  const previews = kinds.filter(row => row.kind !== 'original').reduce((sum, row) => sum + row.bytes, 0);
  const months = [monthKey(now), previousMonth(now)];
  const traffic = await db
    .prepare('SELECT month, up_bytes, down_bytes FROM cloud_media_traffic WHERE room_id = ? AND month IN (?, ?)')
    .bind(roomId, ...months)
    .all<{ month: string; up_bytes: number; down_bytes: number }>()
    .then(result => result.results ?? [])
    .catch(() => []);
  return {
    storage: { project: measured === null ? null : Math.max(0, measured - previews - originals), previews, originals },
    credits: { thisMonth: await creditsOf(db, roomId, months[0]!), lastMonth: await creditsOf(db, roomId, months[1]!) },
    traffic: months.map(month => {
      const row = traffic.find(item => item.month === month);
      return { month, up: row?.up_bytes ?? 0, down: row?.down_bytes ?? 0 };
    }),
    trafficCharged: false,
  };
}
