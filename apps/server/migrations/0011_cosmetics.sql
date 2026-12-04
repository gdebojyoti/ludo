-- The Cosmetics each Account owns, and has equipped, by the id `@ludo/shared`'s economy config gives each one.
CREATE TABLE ludo.account_cosmetics (
  account_id uuid NOT NULL REFERENCES ludo.seen_accounts (account_id),
  cosmetic_id text NOT NULL,
  -- How it came, which a chargeback needs to know (ADR-0012): bought with Coins. Levels, Achievements and the Supporter
  -- pack each add their own way when they're built.
  source text NOT NULL CHECK (source IN ('bought')),
  obtained_at timestamptz NOT NULL,
  PRIMARY KEY (account_id, cosmetic_id)
);

-- The one Cosmetic an Account has equipped in each Slot. A Slot left at its default has no row. The foreign key covers
-- both columns, so an Account can equip only what it owns.
CREATE TABLE ludo.equipped_cosmetics (
  account_id uuid NOT NULL,
  slot text NOT NULL,
  cosmetic_id text NOT NULL,
  PRIMARY KEY (account_id, slot),
  FOREIGN KEY (account_id, cosmetic_id) REFERENCES ludo.account_cosmetics (account_id, cosmetic_id)
);

-- Buying a Cosmetic is a row of the Account's ledger, its Coins below zero, which says which Cosmetic it paid for.
ALTER TABLE ludo.ledger ADD COLUMN cosmetic_id text;
ALTER TABLE ludo.ledger DROP CONSTRAINT ledger_source_check;
ALTER TABLE ludo.ledger ADD CONSTRAINT ledger_source_check
  CHECK (source IN ('signUpBonus', 'game', 'achievement', 'cosmetic'));
ALTER TABLE ludo.ledger ADD CHECK ((source = 'cosmetic') = (cosmetic_id IS NOT NULL));
