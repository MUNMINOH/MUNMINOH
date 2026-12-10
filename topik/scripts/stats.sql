-- 6주 실험 현황: npx wrangler d1 execute levelup --remote --file scripts/stats.sql
-- 크리에이터 코드(ref)별 퍼널: 방문 → 퀴즈 시작 → 퀴즈 완료 → 결제 화면 → 결제 버튼 → 알림 신청
SELECT ref,
  SUM(type = 'landing') AS visit, SUM(type = 'quiz_start') AS start, SUM(type = 'quiz_done') AS done,
  SUM(type = 'paywall') AS paywall, SUM(type = 'checkout') AS checkout, SUM(type = 'waitlist') AS waitlist,
  SUM(type = 'practice') AS practice
FROM events GROUP BY ref ORDER BY visit DESC;
-- 나라별 방문
SELECT country, COUNT(*) AS visit FROM events WHERE type = 'landing' GROUP BY country ORDER BY visit DESC LIMIT 10;
-- 퀴즈 답: 목적·목표 등급·시험까지 기간 분포
SELECT json_extract(answers, '$.why') AS why, json_extract(answers, '$.target') AS target, json_extract(answers, '$.exam') AS exam, COUNT(*) AS n
FROM results GROUP BY 1, 2, 3 ORDER BY n DESC LIMIT 20;
