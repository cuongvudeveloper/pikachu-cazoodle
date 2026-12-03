-- Cazoodle schema, version 8: reviewed answer keys for the Olympia question bank.
-- The rows come from data/olympia/questions_reviewed.csv (re-run the Olympia seed after migrating).
-- accepted_answers: "|"-separated forms in A-Z and 0-9 only, e.g. 'THATGIAKIEMCHUNG|TGKC'.
-- required_keywords: ";"-separated groups of "|"-separated alternatives, e.g. 'DONG;TUONG;KINH';
-- a guess containing one keyword of every group is also accepted. Both may be empty.
ALTER TABLE olympia_questions ADD COLUMN accepted_answers TEXT NOT NULL DEFAULT '' CHECK (length(accepted_answers) <= 8000);
ALTER TABLE olympia_questions ADD COLUMN required_keywords TEXT NOT NULL DEFAULT '' CHECK (length(required_keywords) <= 2000);
