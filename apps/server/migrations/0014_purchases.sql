-- A pack bought with money (ADR-0021) is a row of the Account's ledger, which names the payment gateway that took the
-- payment, the gateway's own ID for the payment, and the pack, by the id `@ludo/shared`'s economy config gives it. Its
-- Coins never count towards the Coin cap, which counts only Games' rows.
ALTER TABLE ludo.ledger ADD COLUMN gateway text, ADD COLUMN payment_id text, ADD COLUMN pack_id text;
ALTER TABLE ludo.ledger DROP CONSTRAINT ledger_source_check;
ALTER TABLE ludo.ledger ADD CONSTRAINT ledger_source_check
  CHECK (source IN ('signUpBonus', 'game', 'achievement', 'cosmetic', 'purchase'));
-- A purchase's row has all three, and any other row none.
ALTER TABLE ludo.ledger ADD CONSTRAINT ledger_purchase_check CHECK (CASE WHEN source = 'purchase'
  THEN gateway IS NOT NULL AND payment_id IS NOT NULL AND pack_id IS NOT NULL
  ELSE gateway IS NULL AND payment_id IS NULL AND pack_id IS NULL END);

-- Each payment is credited once, however many times its gateway confirms it. Two gateways' IDs may look alike, so the
-- gateway is part of the key.
CREATE UNIQUE INDEX ledger_purchase ON ludo.ledger (gateway, payment_id) WHERE source = 'purchase';
