-- The board of the raid. 1 database for Cloudflare D1, bound to the site as DB.
-- To set it up, 1 time:  wrangler d1 execute <name of the database> --remote --file db/board.sql
-- What stands here: a made-up name, a score, the presses of the run, and the day. No address, no browser, no hour.
--
-- A player takes his own rows out with the button "Take me off the board".
-- To take out somebody who cheats, put his day and his name into these 3 lines, and run all of them in this order:
--   UPDATE curve SET n = n - 1 WHERE (day, rules, step) IN (SELECT day, rules, step FROM runs WHERE day = '2026-12-25' AND name = 'RED FOX 42');
--   INSERT OR IGNORE INTO banned (day, owner) SELECT day, owner FROM runs WHERE day = '2026-12-25' AND name = 'RED FOX 42';
--   DELETE FROM runs WHERE day = '2026-12-25' AND name = 'RED FOX 42';
-- The row is gone from the page after 20 seconds, on the board of an old day after 5 minutes. This browser cannot come back on this day.

CREATE TABLE IF NOT EXISTS runs (
  day    TEXT    NOT NULL,           -- 2026-12-25. A raid begins at 10:00 UTC
  rules  INTEGER NOT NULL,           -- RULES in data.ts. Scores of other rules stand on another board
  owner  TEXT    NOT NULL,           -- a fingerprint of the day and the secret of 1 browser. Another one each day, so nobody can follow a player
  run    TEXT    NOT NULL,           -- a fingerprint of the score and the splits: the same run stands here 1 time
  name   TEXT    NOT NULL,           -- 2 words and a number from the list of the game
  score  INTEGER NOT NULL,
  step   INTEGER NOT NULL,           -- where this score counts in the table below
  wave   INTEGER NOT NULL,
  splits TEXT    NOT NULL,           -- the score after each wave, as JSON
  log    TEXT    NOT NULL,           -- the presses. Empty after 2 weeks
  PRIMARY KEY (day, rules, run),
  UNIQUE (day, rules, name),         -- a name belongs to 1 browser per day
  UNIQUE (day, rules, owner)         -- 1 browser has 1 row per day: its best run
);
CREATE INDEX IF NOT EXISTS runs_day ON runs (day, rules, score DESC);
CREATE INDEX IF NOT EXISTS runs_all ON runs (rules, score DESC);
CREATE INDEX IF NOT EXISTS runs_log ON runs (day) WHERE log <> '';

-- How many runs ended between 2 scores. That is all that stays of a run behind place 200.
CREATE TABLE IF NOT EXISTS curve (
  day   TEXT    NOT NULL,
  rules INTEGER NOT NULL,
  step  INTEGER NOT NULL,
  n     INTEGER NOT NULL,
  PRIMARY KEY (day, rules, step)
) WITHOUT ROWID;

-- How many new players came from 1 of 1,024 groups of networks today. So 1 program cannot fill the board.
-- The server makes the number of the group from the address and its own key, another one each day. It cannot be turned back into an address.
CREATE TABLE IF NOT EXISTS gate (
  day  TEXT    NOT NULL,
  part INTEGER NOT NULL,
  n    INTEGER NOT NULL,
  PRIMARY KEY (day, part)
) WITHOUT ROWID;

-- Browsers that the operator has taken off the board of 1 day.
CREATE TABLE IF NOT EXISTS banned (
  day   TEXT NOT NULL,
  owner TEXT NOT NULL,
  PRIMARY KEY (day, owner)
) WITHOUT ROWID;

-- 1 random key. With it the server signs a check that is not finished yet. It makes the key itself.
CREATE TABLE IF NOT EXISTS seal (
  id  INTEGER PRIMARY KEY CHECK (id = 1),
  key TEXT NOT NULL
);
