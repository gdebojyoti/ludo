-- The Titles each Account holds (ADR-0019), by the id `@ludo/shared`'s config gives each Title. Only who holds which
-- is kept here, never in the repo, which is public. A Title given by Ludo's owner can be taken back, which deletes its
-- row; one an Achievement gives never is.
CREATE TABLE ludo.account_titles (
  account_id uuid NOT NULL REFERENCES ludo.seen_accounts (account_id),
  title_id text NOT NULL,
  -- How it came: given by Ludo's owner. Achievements add their own way when they're built (#81).
  source text NOT NULL CHECK (source IN ('given')),
  given_at timestamptz NOT NULL,
  PRIMARY KEY (account_id, title_id)
);

-- Finds who holds a Title, so an exclusive one is given to one Account at a time.
CREATE INDEX account_titles_title_id ON ludo.account_titles (title_id);
