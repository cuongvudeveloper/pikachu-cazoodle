-- Cazoodle schema, version 7: register the Olympia quiz game. Rooms, matches and the stats tables
-- reference games(id), so rooms of the game fail without this row. Its questions live in
-- olympia_questions (0006).
INSERT INTO games (id) VALUES ('olympia');
