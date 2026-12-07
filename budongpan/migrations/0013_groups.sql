-- 회원이 만드는 모임 (모임마다 채팅방 하나. 메시지는 chat_messages 에 room = 'g' || id 로 남김)
CREATE TABLE chat_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,                    -- 주소에 쓰는 무작위 값 (/lounge/chat/g/<code>)
  owner_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  intro TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL,
  area TEXT,
  visibility TEXT NOT NULL DEFAULT 'public',    -- public: 모임 목록에 보임 | link: 주소를 아는 사람만
  join_mode TEXT NOT NULL DEFAULT 'open',       -- open: 바로 참여 | approve: 방장이 승인
  industry_only INTEGER NOT NULL DEFAULT 0,     -- 1 이면 업계 인증한 회원만
  member_count INTEGER NOT NULL DEFAULT 1,
  last_msg_at TEXT,
  status TEXT NOT NULL DEFAULT 'visible',       -- visible | temp_hidden | removed
  hidden_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX chat_groups_list ON chat_groups(status, visibility, last_msg_at);
CREATE INDEX chat_groups_owner ON chat_groups(owner_id, status);

CREATE TABLE chat_group_members (
  group_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  state TEXT NOT NULL,                          -- owner | member | pending | banned
  as_role TEXT NOT NULL DEFAULT '',             -- 이 모임에서 보일 역할 (MEMBER_ROLES id 또는 industry)
  note TEXT NOT NULL DEFAULT '',                -- 승인제 모임 참여 신청 한마디
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX chat_group_members_user ON chat_group_members(user_id, state);

-- 모임 채팅에서 방장이 쓴 메시지 표시
ALTER TABLE chat_messages ADD COLUMN is_host INTEGER NOT NULL DEFAULT 0;
