-- The account key of the project overview (docs/Features/Project-Overview.md, Account key; functions/lib/accountKey.ts).
-- The key is made in the browser. The server keeps it only wrapped, once per lock (a passphrase now; a passkey or a
-- linked device later), and can open none of the locks. `body` is the lock as the browser made it (JSON).
CREATE TABLE IF NOT EXISTS account_key_locks (
  user_id TEXT NOT NULL REFERENCES users(id),
  lock_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  kid TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, lock_id)
);

-- Per shared project of an account: name, room key and the like, sealed under the account key `sealed_kid`.
ALTER TABLE account_rooms ADD COLUMN sealed TEXT;
ALTER TABLE account_rooms ADD COLUMN sealed_kid TEXT;
ALTER TABLE account_rooms ADD COLUMN sealed_at TEXT;
