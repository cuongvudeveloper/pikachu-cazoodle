-- Announcement: room voice chat. Shipped as a migration so it appears with the deploy;
-- published_at is the time the migration is applied.
INSERT INTO announcements (title, body) VALUES
  ('Tính năng mới: Trò chuyện thoại',
   'Đã có trò chuyện thoại trong phòng! Bấm "Vào thoại" ở ô "Thoại" cạnh khung chat để nói chuyện với mọi người trong phòng.');
