-- Cazoodle schema, version 15: content hashes for de-duplicating the Olympia question bank.
-- normalized_question_hashed, normalized_answer_hashed: SHA-256 (hex) of the normalized question and
-- answer text, written by scripts/olympia-seed.ts. A duplicate has both equal. D1 has no SHA-256
-- function, so existing rows stay '' until the Olympia seed is re-run after migrating.
-- The index is not UNIQUE: the bank already holds duplicates, and VCNV rows of different matches may
-- be equal.
ALTER TABLE olympia_questions ADD COLUMN normalized_question_hashed TEXT NOT NULL DEFAULT '' CHECK (length(normalized_question_hashed) IN (0, 64));
ALTER TABLE olympia_questions ADD COLUMN normalized_answer_hashed TEXT NOT NULL DEFAULT '' CHECK (length(normalized_answer_hashed) IN (0, 64));

CREATE INDEX idx_olympia_questions_content_hash ON olympia_questions (normalized_question_hashed, normalized_answer_hashed);
