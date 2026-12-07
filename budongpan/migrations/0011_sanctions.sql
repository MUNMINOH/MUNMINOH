-- 운영정책 위반 제재: 경고 → 7일 → 30일 → 180일 → 영구 (1년 지나면 횟수에서 빠짐)
ALTER TABLE users ADD COLUMN restricted_until TEXT;  -- 이 시각까지 글·댓글·매물·공고 올리기 제한 (영구는 9999-12-31)

CREATE TABLE sanctions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  level TEXT NOT NULL,            -- warn | d7 | d30 | d180 | perm | lift(해제)
  reason TEXT NOT NULL,           -- 회원에게 보이는 사유
  target TEXT,                    -- 근거가 된 게시물 (post:12, listing:3 …)
  until TEXT,                     -- 제한 끝 (경고·해제는 NULL)
  admin_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX sanctions_user ON sanctions(user_id, created_at);
