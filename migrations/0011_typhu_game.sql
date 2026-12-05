-- Cazoodle schema, version 11: register the Cờ tỷ phú game. Rooms, matches and the stats tables
-- reference games(id), so rooms of the game fail without this row.
INSERT INTO games (id) VALUES ('typhu');

-- Announce the new game with the deploy that adds it.
INSERT INTO announcements (title, body) VALUES
  ('Game mới: Cờ tỷ phú',
   'Cờ tỷ phú đã có mặt! Mua đất khắp Việt Nam, xây nhà, đấu giá và trao đổi với bạn bè. Dùng lại các nhân vật và phông nền của Cờ cá ngựa. Tạo phòng ngay cho 2 đến 6 người chơi.');
