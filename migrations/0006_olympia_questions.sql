-- Cazoodle schema, version 6: question bank for the Olympia quiz game.
-- Schema only. The rows come from data/olympia/questions.csv and are loaded by
-- `npm run db:seed:olympia:local` / `db:seed:olympia:remote` (scripts/olympia-seed.ts), an
-- idempotent upsert keyed on qid, so the test databases stay small.
--
-- qid is the source id: '<season>-<match>-<round>-<number>', e.g. '26-Final-KD-A1.2'.
-- round: KD = Khởi động (warm-up), VCNV = Vượt chướng ngại vật (obstacle; answers are row words
-- with spaces removed, e.g. 'KỸNĂNG'), VD = Về đích (finish).
CREATE TABLE olympia_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  qid TEXT NOT NULL UNIQUE CHECK (length(qid) BETWEEN 1 AND 64),
  season INTEGER NOT NULL CHECK (season > 0),
  match_code TEXT NOT NULL CHECK (length(match_code) BETWEEN 1 AND 32),
  round TEXT NOT NULL CHECK (round IN ('KD', 'VCNV', 'VD')),
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 40),
  question TEXT NOT NULL CHECK (length(question) BETWEEN 1 AND 2000),
  answer TEXT NOT NULL CHECK (length(answer) BETWEEN 1 AND 2000)
);

CREATE INDEX idx_olympia_questions_round_subject ON olympia_questions (round, subject);
