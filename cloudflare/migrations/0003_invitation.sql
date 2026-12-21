-- A new signing URL starts with no email history. Existing "sent" contracts
-- only indicate URL issuance, not that a message was sent.
ALTER TABLE cs_signing_sessions ADD COLUMN invitation_status TEXT
  CHECK (invitation_status IN ('accepted', 'failed', 'unknown'));
ALTER TABLE cs_signing_sessions ADD COLUMN invitation_at TEXT;
