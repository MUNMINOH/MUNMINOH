-- 말머리와 답변 채택, 동네별 모아보기
ALTER TABLE posts ADD COLUMN tag TEXT;
ALTER TABLE posts ADD COLUMN solved_comment_id INTEGER;
CREATE INDEX posts_tag ON posts(lounge, tag, status, created_at);
CREATE INDEX posts_area_all ON posts(area, status, created_at);
