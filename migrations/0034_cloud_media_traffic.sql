-- Traffic of media in the cloud, per room and month (functions/lib/cloudUsage.ts): bytes that went up into the
-- bucket and bytes read out of it through the media route. One row per room and month, added up, never one per
-- request, and nothing about who moved them. Traffic costs no credits today; the sharing dialog shows it.
CREATE TABLE IF NOT EXISTS cloud_media_traffic (
  room_id TEXT NOT NULL,
  month TEXT NOT NULL,
  up_bytes INTEGER NOT NULL DEFAULT 0,
  down_bytes INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (room_id, month)
);
