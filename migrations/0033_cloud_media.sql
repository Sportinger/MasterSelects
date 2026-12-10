-- Media of shared projects in the cloud (docs/Features/Collaboration-Protocol.md, Cloud storage; functions/lib/cloudMedia.ts).
-- The objects lie sealed in R2 (binding COLLAB_MEDIA) under '<room>/<kind>/<name>'. This is the book of them: what is
-- charged and what is deleted comes from here, so the daily run never has to list the bucket.
CREATE TABLE IF NOT EXISTS cloud_media_objects (
  room_id TEXT NOT NULL,
  -- Chosen by the uploading device: an HMAC under the room key, so the server cannot tell which file it is.
  name TEXT NOT NULL,
  -- 'original', 'preview', 'artifact' or 'info'. Originals are deleted first.
  kind TEXT NOT NULL,
  -- Size in the bucket. For an original still going up: the size it will have.
  bytes INTEGER NOT NULL,
  -- Multipart upload of an original while it is open; null once complete.
  upload_id TEXT,
  uploaded_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  completed_at TEXT,
  PRIMARY KEY (room_id, name)
);
CREATE INDEX IF NOT EXISTS idx_cloud_media_objects_kind ON cloud_media_objects(room_id, kind);

-- Parts of open multipart uploads. R2 stores (and charges) them before the upload is complete, so they count too.
CREATE TABLE IF NOT EXISTS cloud_media_parts (
  room_id TEXT NOT NULL,
  name TEXT NOT NULL,
  part_number INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  etag TEXT NOT NULL,
  PRIMARY KEY (room_id, name, part_number)
);

-- Originals switched off (or due for deletion): removed after the operator was told; the rest at least 30 days later.
ALTER TABLE cloud_projects ADD COLUMN originals_off_at TEXT;
ALTER TABLE cloud_projects ADD COLUMN originals_deleted_at TEXT;

-- The size the current month is paid for. When a room grows within a paid month (originals coming in), the daily run
-- charges the difference for the rest of the month, once per room and day (functions/lib/cloudStorage.ts, topUp).
-- paid_bytes counts only for the month in paid_bytes_month: a month charged without noting its size (by an older version
-- of the Pages code) starts from the size measured then, so nothing is charged twice.
ALTER TABLE cloud_projects ADD COLUMN paid_bytes INTEGER;
ALTER TABLE cloud_projects ADD COLUMN paid_bytes_month TEXT;
