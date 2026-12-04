-- Whether each finished Game counts towards stats, Rivals, Streaks and Achievements, decided once, as it ends, and kept,
-- so tuning the config later never changes past records (ADR-0018).

-- How many Rounds were played: the winner's own Turns, counting the one the Game ended in. Null for the Games kept
-- before this, as their Rounds weren't recorded.
ALTER TABLE ludo.game_results ADD COLUMN rounds integer CHECK (rounds >= 1);

-- Whether the Game counts: unless it was won by forfeit before its Game mode's minimum Rounds, or fewer than two of its
-- Players joined through the web app, so a Player's only opponents were AI Players.
ALTER TABLE ludo.game_results ADD COLUMN counts boolean;

-- The Games kept before this are judged once, here, by the rule they were paid by: won by forfeit, with only the winner
-- not having Left, before 3 Turns in all, the minimum then. Each count(*) looks at the Game's own Players, as a
-- correlated subquery does in MySQL too.
UPDATE ludo.game_results SET counts =
  NOT (
    turns_played < 3
    AND (SELECT count(*) FROM ludo.game_result_players p WHERE p.game_id = game_results.game_id AND NOT p.has_left) = 1
  )
  AND (SELECT count(*) FROM ludo.game_result_players p
    WHERE p.game_id = game_results.game_id AND p.joined_via = 'webApp') >= 2;

-- Every Game has its decision from here on, so it can be required.
ALTER TABLE ludo.game_results ALTER COLUMN counts SET NOT NULL;
