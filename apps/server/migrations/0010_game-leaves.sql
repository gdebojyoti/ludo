-- Each time an Account Left a Game during play, kept as it happens, as Leaving ends its Streak there and then, however the
-- Game turns out (ADR-0018). A Game's result is kept only once it ends, if at all, so there's no foreign key to
-- `game_results`. Games against only AI Players have no row here, as Leaving one ends no Streak.
CREATE TABLE ludo.game_leaves (
  -- Keyed by Account first, so the key also finds an Account's Leaves.
  account_id uuid NOT NULL,
  game_id uuid NOT NULL,
  mode text NOT NULL CHECK (mode IN ('classic', 'oneKillWin')),
  left_at timestamptz NOT NULL,
  PRIMARY KEY (account_id, game_id)
);

-- A Game can have 0 Rounds: when every other Player Leaves before the winner has had a Turn. Its result was refused, as
-- at least 1 was required. Postgres can't change a CHECK, so it's dropped and made again.
ALTER TABLE ludo.game_results DROP CONSTRAINT game_results_rounds_check;
ALTER TABLE ludo.game_results ADD CONSTRAINT game_results_rounds_check CHECK (rounds >= 0);
