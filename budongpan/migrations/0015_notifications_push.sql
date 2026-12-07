-- 앱 알림: 내 글에 댓글, 내가 댓글 단 글에 새 댓글, 내 답 채택
-- 같은 글의 안 읽은 알림은 한 줄로 모아요 (n = 모인 개수)
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,                 -- comment | reply | solved
  post_id INTEGER NOT NULL,
  comment_id INTEGER,                 -- 가장 최근 댓글
  n INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  read_at TEXT
);
CREATE INDEX notifications_user ON notifications(user_id, id DESC);
CREATE INDEX notifications_unread ON notifications(user_id, kind, post_id) WHERE read_at IS NULL;

-- 푸시 알림을 켠 기기 (한 사람이 여러 기기)
CREATE TABLE push_subs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  device TEXT,                        -- android | ios | desktop (운영 통계용)
  fails INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX push_subs_user ON push_subs(user_id);

-- 서버가 쓰는 열쇠 (웹 푸시 VAPID). 처음 쓸 때 만들어 넣어요.
CREATE TABLE app_keys (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
