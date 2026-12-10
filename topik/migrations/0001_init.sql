-- 퍼널 단계: 한 방문(sid)당 단계별 1번만 셉니다 (새로고침으로 숫자 부풀림 방지)
CREATE TABLE events (
  sid TEXT NOT NULL,
  type TEXT NOT NULL,
  ref TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  ts INTEGER NOT NULL,
  PRIMARY KEY (sid, type)
);
CREATE INDEX events_ref ON events (ref, type);

-- 퀴즈 답 (어떤 사람이 오는지 보려고: 목표 등급, 시험까지 기간, 목적 등)
CREATE TABLE results (
  sid TEXT PRIMARY KEY,
  ref TEXT NOT NULL DEFAULT '',
  answers TEXT NOT NULL,
  est INTEGER NOT NULL,
  ts INTEGER NOT NULL
);

-- 결제가 열리기 전 '열리면 알림' 이메일
CREATE TABLE waitlist (
  email TEXT PRIMARY KEY,
  sid TEXT NOT NULL,
  ref TEXT NOT NULL DEFAULT '',
  ts INTEGER NOT NULL
);
