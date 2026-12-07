-- 건물주·임차인 모임: 글에 동네(선택)를 붙여 동네별로 모일 수 있게
ALTER TABLE posts ADD COLUMN area TEXT;
CREATE INDEX posts_area ON posts(lounge, area, status, created_at);
