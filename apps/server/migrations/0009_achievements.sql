-- The Achievements each Account has earned (ADR-0019), as rows of its ledger: every Achievement gives XP, so each one
-- earned has a row, which says when, and what it gave. There's no other record of it to fall out of step with.

-- Which Achievement the row is from, by the id `@ludo/shared`'s config gives it.
ALTER TABLE ludo.ledger ADD COLUMN achievement_id text;

-- Postgres can't change a CHECK, so the one on the source is dropped and made again with the new source in it.
ALTER TABLE ludo.ledger DROP CONSTRAINT ledger_source_check;
ALTER TABLE ludo.ledger ADD CONSTRAINT ledger_source_check CHECK (source IN ('signUpBonus', 'game', 'achievement'));

-- An Achievement's row has its id, and any other row none.
ALTER TABLE ludo.ledger ADD CHECK ((source = 'achievement') = (achievement_id IS NOT NULL));

-- Each Achievement is earned once per Account. Partial, as the Sign-up bonus's index is.
CREATE UNIQUE INDEX ledger_achievement ON ludo.ledger (account_id, achievement_id) WHERE source = 'achievement';

-- A Title can now come from an Achievement, which its row names, and is then never taken back.
ALTER TABLE ludo.account_titles ADD COLUMN achievement_id text;
ALTER TABLE ludo.account_titles DROP CONSTRAINT account_titles_source_check;
ALTER TABLE ludo.account_titles ADD CONSTRAINT account_titles_source_check CHECK (source IN ('given', 'achievement'));
ALTER TABLE ludo.account_titles ADD CHECK ((source = 'achievement') = (achievement_id IS NOT NULL));
