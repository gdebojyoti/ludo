-- A Cosmetic can now come from a Level (ADR-0017), which its row names.
ALTER TABLE ludo.account_cosmetics ADD COLUMN level integer;
ALTER TABLE ludo.account_cosmetics DROP CONSTRAINT account_cosmetics_source_check;
ALTER TABLE ludo.account_cosmetics ADD CONSTRAINT account_cosmetics_source_check CHECK (source IN ('bought', 'level'));
ALTER TABLE ludo.account_cosmetics ADD CHECK ((source = 'level') = (level IS NOT NULL));
