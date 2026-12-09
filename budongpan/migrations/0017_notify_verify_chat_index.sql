-- 인증 결과 알림: 글과 상관없는 알림(kind = 'verify')은 post_id 를 0 으로 두고, 내용을 note 에 담아요
--   note: "ok|lounge" 또는 "no|lounge|반려 사유"
ALTER TABLE notifications ADD COLUMN note TEXT;

-- 채팅방 목록(오늘 메시지 수·마지막 메시지)을 방별로 바로 찾게 해요 (30일치 전체를 훑지 않게)
CREATE INDEX IF NOT EXISTS chat_room_status_at ON chat_messages(room, status, created_at);
