-- Sorts text as people read it: numbers by value ("2 …" before "10 …") and
-- German letters in dictionary order (Ä with A). Used for the products
-- list's title sort.
CREATE COLLATION IF NOT EXISTS "natural_de" (provider = icu, locale = 'de-CH-u-kn');
