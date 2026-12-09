-- Error reports store no device ID (privacy policy, section 5). Current Functions already write NULL, but every
-- older Pages deployment stays reachable at its own <hash>.masterselects.pages.dev address and writes to the same
-- database with its own code. These triggers clear device_id whatever code inserted or updated the row.
--
-- Correct with recursive_triggers on or off: the insert trigger's UPDATE writes NULL, so the update trigger's
-- WHEN never matches it. INSERT OR IGNORE that ignores a row inserts nothing and fires nothing.
-- D1 notes: upper-case BEGIN/END and no CASE in the body (D1's statement splitter ends a trigger at the
-- first upper-case END).

CREATE TRIGGER IF NOT EXISTS app_diagnostic_events_no_device_id_insert
AFTER INSERT ON app_diagnostic_events
WHEN NEW.device_id IS NOT NULL
BEGIN
  UPDATE app_diagnostic_events SET device_id = NULL WHERE rowid = NEW.rowid;
END;

CREATE TRIGGER IF NOT EXISTS app_diagnostic_events_no_device_id_update
AFTER UPDATE OF device_id ON app_diagnostic_events
WHEN NEW.device_id IS NOT NULL
BEGIN
  UPDATE app_diagnostic_events SET device_id = NULL WHERE rowid = NEW.rowid;
END;
