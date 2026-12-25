-- The mailbox of the council. 1 database for Cloudflare D1, bound to the site as COUNCIL.
-- To set it up, 1 time:  wrangler d1 execute <name of the database> --remote --file db/council.sql
-- What stands here: locked words, times and fingerprints. No name, no address, no browser. The words can be opened only in
-- the browser of the guest, at the desk of the owner, and in the house (src/council/lock.ts). Everything of a question goes after 7 days.

CREATE TABLE IF NOT EXISTS doors (
  print TEXT    NOT NULL PRIMARY KEY, -- SHA-256 of the key that opens this door
  kind  TEXT    NOT NULL CHECK (kind IN ('guest', 'house', 'desk')),
  a_day INTEGER NOT NULL,             -- questions in 24 hours
  until INTEGER NOT NULL,             -- all times are milliseconds since 1970
  shut  INTEGER NOT NULL DEFAULT 0,
  day   INTEGER NOT NULL DEFAULT 0,   -- the last day that somebody came, and what the calls of that day have cost
  spent INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS questions (
  id    TEXT    NOT NULL PRIMARY KEY, -- 32 letters that the browser has thrown
  door  TEXT    NOT NULL,
  asked INTEGER NOT NULL,
  words TEXT    NOT NULL,             -- locked
  taken INTEGER NOT NULL DEFAULT 0,   -- the house has fetched it
  held  INTEGER NOT NULL DEFAULT 0,   -- the seats in the house have answered, and the others wait for the word of the owner
  word  TEXT    NOT NULL DEFAULT '',  -- locked: the owner says yes or no. Only the house can read which one
  done  INTEGER NOT NULL DEFAULT 0,
  why   TEXT    NOT NULL DEFAULT '',  -- 'asleep', 'lost' or 'busy': no answer, and it does not count. 'kept' or 'late': the owner did not say yes
  last  TEXT    NOT NULL DEFAULT '',  -- locked: where the seats agree, and where they split
  news  INTEGER NOT NULL DEFAULT 0    -- the number of its last change
) WITHOUT ROWID;
-- The house looks for work each second, so each kind of open question has its own short list. A free plan reads 5,000,000 rows a day.
CREATE INDEX IF NOT EXISTS questions_line ON questions (asked) WHERE done = 0 AND held = 0;
CREATE INDEX IF NOT EXISTS questions_held ON questions (held) WHERE done = 0 AND held > 0;
CREATE INDEX IF NOT EXISTS questions_word ON questions (asked) WHERE done = 0 AND word <> '';
CREATE INDEX IF NOT EXISTS questions_door ON questions (door, asked);
CREATE INDEX IF NOT EXISTS questions_door_news ON questions (door, news);
CREATE INDEX IF NOT EXISTS questions_news ON questions (news);
CREATE INDEX IF NOT EXISTS questions_age ON questions (asked);

CREATE TABLE IF NOT EXISTS answers (
  question TEXT    NOT NULL,
  seat     TEXT    NOT NULL,
  at       INTEGER NOT NULL,
  words    TEXT    NOT NULL,           -- locked
  flag     INTEGER NOT NULL DEFAULT 0, -- when the guest said that it breaks the law
  report   INTEGER NOT NULL DEFAULT 0, -- and the number of that report
  PRIMARY KEY (question, seat)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS answers_report ON answers (report) WHERE report > 0;

-- What lies on the desk of the owner: the same question, locked with the key of the desk.
CREATE TABLE IF NOT EXISTS desk (
  question TEXT    NOT NULL PRIMARY KEY,
  at       INTEGER NOT NULL,
  words    TEXT    NOT NULL            -- locked
) WITHOUT ROWID;

-- When the house called last. If it is silent, the council sleeps. And the number of the last change of any question.
CREATE TABLE IF NOT EXISTS house (
  id   INTEGER PRIMARY KEY CHECK (id = 1),
  seen INTEGER NOT NULL,
  news INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO house (id, seen) VALUES (1, 0);

-- Each change that a page shows gets the next number. So a page asks only for what is newer than the last number that it has.
-- Nothing is searched for that, and it does not matter that 2 servers have different clocks.
CREATE TRIGGER IF NOT EXISTS question_asked AFTER INSERT ON questions BEGIN
  UPDATE house SET news = news + 1;
  UPDATE questions SET news = (SELECT news FROM house) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS question_moved AFTER UPDATE OF taken, held, word, done ON questions BEGIN
  UPDATE house SET news = news + 1;
  UPDATE questions SET news = (SELECT news FROM house) WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS answer_came AFTER INSERT ON answers BEGIN
  UPDATE house SET news = news + 1;
  UPDATE questions SET news = (SELECT news FROM house) WHERE id = NEW.question;
END;
CREATE TRIGGER IF NOT EXISTS answer_changed AFTER UPDATE OF words ON answers BEGIN
  UPDATE house SET news = news + 1;
  UPDATE questions SET news = (SELECT news FROM house) WHERE id = NEW.question;
END;
CREATE TRIGGER IF NOT EXISTS answer_reported AFTER UPDATE OF flag ON answers BEGIN
  UPDATE house SET news = news + 1;
  UPDATE answers SET report = (SELECT news FROM house) WHERE question = NEW.question AND seat = NEW.seat;
END;
CREATE TRIGGER IF NOT EXISTS paper_came AFTER INSERT ON desk BEGIN
  UPDATE house SET news = news + 1;
  UPDATE questions SET news = (SELECT news FROM house) WHERE id = NEW.question;
END;
CREATE TRIGGER IF NOT EXISTS paper_changed AFTER UPDATE ON desk BEGIN
  UPDATE house SET news = news + 1;
  UPDATE questions SET news = (SELECT news FROM house) WHERE id = NEW.question;
END;
