-- Enforcing the cloud storage deadlines (docs/Features/Collaboration-Protocol.md, Cloud storage; functions/lib/cloudEnforcement.ts).
-- Every step is behind its own switch (CLOUD_ENFORCE); with all switches off these columns stay empty.
-- When the room was made read-only for lack of payment; cleared by a payment.
ALTER TABLE cloud_projects ADD COLUMN locked_at TEXT;
-- The operator asked to keep this room: it is never deleted while set (POST /api/admin/cloud-storage, action hold).
ALTER TABLE cloud_projects ADD COLUMN operator_hold INTEGER NOT NULL DEFAULT 0;
-- When the cloud copy was deleted; the row stays with tier 'off' as the record of it.
ALTER TABLE cloud_projects ADD COLUMN deleted_at TEXT;
-- Switched off while the room still kept the project (it drops it once a device has all of it); the daily run removes
-- what is left 30 days later, after the operator was told like before any deletion.
ALTER TABLE cloud_projects ADD COLUMN left_content_at TEXT;

-- Each notice (mail to the paying person) once per room, kind and due day.
CREATE TABLE IF NOT EXISTS cloud_notices (
  room_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  due_on TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (room_id, kind, due_on)
);
