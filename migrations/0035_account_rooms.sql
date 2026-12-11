-- Shared projects an account takes part in (docs/Features/Project-Overview.md; functions/lib/accountRooms.ts).
-- Members live inside each room (Durable Object) under ids the server derives per room, so nothing on the server could
-- list "my projects". The door of a room notes here who came in with an account; the list asks the room again before
-- it shows a row, so a removed member drops out. Project names are never stored in plain text.
CREATE TABLE IF NOT EXISTS account_rooms (
  user_id TEXT NOT NULL REFERENCES users(id),
  room_id TEXT NOT NULL,
  -- 1 when this account opened (created) the room: it shared the project.
  created INTEGER NOT NULL DEFAULT 0,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (user_id, room_id)
);
CREATE INDEX IF NOT EXISTS idx_account_rooms_room ON account_rooms(room_id);
