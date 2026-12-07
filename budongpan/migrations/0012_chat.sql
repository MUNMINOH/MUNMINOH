-- 실시간 채팅방 메시지 (방 연결·전달은 Durable Object, 기록·신고·제재는 D1)
CREATE TABLE chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  author_industry TEXT NOT NULL,   -- 글과 같은 표시: 업종 id, m:역할, team
  author_years TEXT NOT NULL DEFAULT '',
  handle TEXT NOT NULL,            -- 방·날짜마다 바뀌는 익명 꼬리표 (#K7Q). 같은 날 같은 방에서만 같은 사람인지 알 수 있음
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible', -- visible | temp_hidden | removed
  hidden_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX chat_room_id ON chat_messages(room, id);
CREATE INDEX chat_user ON chat_messages(user_id, created_at);
