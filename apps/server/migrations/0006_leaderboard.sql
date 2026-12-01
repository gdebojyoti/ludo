-- The weekly Leaderboard (ADR-0012), worked out from the ledger.

-- Each Account's Profile ref: what the Leaderboard sends for opening its Profile, so the Account ID is never sent to
-- other Players. Random, so it says nothing about the Account. The Accounts already seen are each given one as the
-- column is added, as a default that's worked out again for each row, such as a random one, is.
ALTER TABLE ludo.seen_accounts ADD COLUMN profile_ref uuid NOT NULL UNIQUE DEFAULT gen_random_uuid();

-- Finds the XP earned from Games against humans since the week started. Partial, so it holds only the rows the
-- Leaderboard counts.
CREATE INDEX ledger_against_humans ON ludo.ledger (created_at) WHERE source = 'game' AND against_humans;
