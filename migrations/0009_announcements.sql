-- Cazoodle schema, version 9: site-wide announcements.
-- An admin publishes an announcement by inserting a row directly in D1, for example:
--   npx wrangler d1 execute pikachu-cazoodle --remote --command \
--     "INSERT INTO announcements (title, body) VALUES ('Tiêu đề', 'Nội dung')"
-- `published_at` defaults to the insert time and is only displayed; the list order and the unread
-- badge go by `id`, so every newly inserted row counts as new. Text is plain (line breaks kept, no HTML).
CREATE TABLE announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  body TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 4000),
  published_at INTEGER NOT NULL DEFAULT (CAST(strftime('%s', 'now') AS INTEGER) * 1000)
);

-- Highest announcement id the user has opened; announcements with a higher id show the unread badge.
ALTER TABLE users ADD COLUMN announcements_seen_id INTEGER NOT NULL DEFAULT 0;

-- What has shipped so far; each published_at is the release commit time.
INSERT INTO announcements (title, body, published_at) VALUES
  ('Chào mừng đến với Cazoodle!',
   'Cazoodle là sân chơi board game nội bộ. Hiện có Pikachu (nối thú) và Cờ cá ngựa: tạo phòng, mời đồng nghiệp hoặc dùng Chơi nhanh. Kết quả mỗi trận được lưu vào lịch sử và bảng xếp hạng.',
   1796150675000),
  ('Cờ cá ngựa 3D',
   'Trận Cờ cá ngựa giờ là bàn cờ 3D toàn màn hình: xúc xắc 3D tung lên bàn, hiệu ứng di chuyển, bảng tên người chơi trên từng chuồng và hướng dẫn điều khiển ngay trong trận. Có thêm nhiều nhân vật với hình 3D riêng để chọn trong phòng chờ.',
   1796176629000),
  ('Ai đang online và tin nhắn riêng',
   'Biểu tượng người dùng trên thanh điều hướng cho biết ai đang online và đang ở phòng nào. Bạn có thể nhắn tin riêng cho từng người; số tin chưa đọc hiện ngay trên nút tin nhắn và trên khung chat của phòng.',
   1796216767000),
  ('Phông nền mới cho Cờ cá ngựa',
   'Chủ phòng chọn phông nền khi tạo phòng hoặc trong phòng chờ, có xem trước trực tiếp: biển, sân khấu concert, vũ trụ, rừng tuyết và nhiều phông khác.',
   1796224922000),
  ('Ảnh đại diện',
   'Bạn có thể tải lên, đổi hoặc xóa ảnh đại diện trong trang Cài đặt. Ảnh được cắt vuông và thu nhỏ ngay trên trình duyệt trước khi gửi.',
   1796230896000),
  ('Xác nhận sẵn sàng trước khi bắt đầu',
   'Trong phòng chờ, mỗi người chơi (trừ chủ phòng) bấm "Sẵn sàng". Chủ phòng chỉ bắt đầu được khi mọi người đã sẵn sàng. Đổi vai trò hoặc đổi luật chơi thì cần xác nhận lại.',
   1796276658000),
  ('Phông nền ngày lễ Việt Nam',
   'Thêm bảy phông nền ngày lễ cho Cờ cá ngựa: Tết, Giáng sinh, Trung thu, Quốc khánh 2/9, Giỗ Tổ Hùng Vương, ngày Phụ nữ (8/3 và 20/10) và ngày Nhà giáo 20/11.',
   1796277975000),
  ('Trò chơi mới: Đường lên đỉnh Olympia',
   'Thi kiến thức theo thể thức Đường lên đỉnh Olympia với hơn 21.000 câu hỏi từ các mùa thi đã phát sóng: Khởi động, Vượt chướng ngại vật và Về đích cùng Ngôi sao hy vọng. Tối đa 4 thí sinh, gõ đáp án và bấm chuông giành quyền trả lời.',
   1796306011000),
  ('Đã có mục Thông báo',
   'Từ nay các tính năng mới và tin tức của Cazoodle sẽ được đăng ở đây. Khi có thông báo mới, biểu tượng chuông trên thanh điều hướng sẽ hiện số thông báo bạn chưa xem.',
   1796320800000);
