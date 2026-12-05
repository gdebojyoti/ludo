-- The one Title each Account shows on its Profile, which its Player picks from those it holds (ADR-0019). An Account
-- with no row shows none, as every Account does until its Player picks one. The foreign key covers both columns, so an
-- Account can show only a Title it holds, and taking back a given Title takes it off the Profile too.
CREATE TABLE ludo.shown_titles (
  account_id uuid PRIMARY KEY,
  title_id text NOT NULL,
  FOREIGN KEY (account_id, title_id) REFERENCES ludo.account_titles (account_id, title_id) ON DELETE CASCADE
);
