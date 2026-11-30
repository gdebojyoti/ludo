-- Each Account's ledger: one row for every change to its Coins or XP, saying where it came from (ADR-0012). The Coin
-- balance is the sum of its rows' Coins, and its XP the sum of their XP. Keyed by Account ID, with no foreign key to
-- `accounts."user"`, which Ludo's role can't reference.
CREATE TABLE ludo.ledger (
  -- Numbered by Postgres, as AUTO_INCREMENT does in MySQL, so rows recorded in the same moment keep their order.
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid NOT NULL,
  coins integer NOT NULL,
  xp integer NOT NULL,
  -- The Sign-up bonus, or a Game. Purchases, spends, achievements and chargebacks come later.
  source text NOT NULL CHECK (source IN ('signUpBonus', 'game')),
  -- The Game it was earned in, and whether that was against humans. There's no foreign key to `game_results`, as a Game
  -- whose result couldn't be kept still pays.
  game_id uuid,
  against_humans boolean,
  created_at timestamptz NOT NULL,
  -- A Game's row has both, and any other row neither.
  CHECK (CASE WHEN source = 'game'
    THEN game_id IS NOT NULL AND against_humans IS NOT NULL
    ELSE game_id IS NULL AND against_humans IS NULL END)
);

-- Finds an Account's rows, and those since the day the Coin cap counts started.
CREATE INDEX ledger_account_id ON ludo.ledger (account_id, created_at);

-- The Sign-up bonus is given once per Account, and each Game pays an Account once. Each is a partial unique index,
-- which MySQL doesn't have: unique only among the rows its WHERE picks out, so an Account can have many Games' rows
-- but only one Sign-up bonus, and one row for each Game.
CREATE UNIQUE INDEX ledger_sign_up_bonus ON ludo.ledger (account_id) WHERE source = 'signUpBonus';
CREATE UNIQUE INDEX ledger_game ON ludo.ledger (account_id, game_id) WHERE source = 'game';

-- A row is never changed or deleted once it's recorded: a mistake is put right by another row. A trigger runs a function
-- before every UPDATE or DELETE on the table, as a MySQL BEFORE trigger does, and this one refuses it with an error.
-- Postgres triggers call a function, written here in PL/pgSQL, its own procedural language, between the `$$` quotes.
CREATE FUNCTION ludo.refuse_ledger_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'The ledger is never changed: record another entry instead';
END
$$;

CREATE TRIGGER ledger_never_changes BEFORE UPDATE OR DELETE ON ludo.ledger
  FOR EACH ROW EXECUTE FUNCTION ludo.refuse_ledger_change();
