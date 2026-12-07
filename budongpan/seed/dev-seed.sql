-- 자동 생성: node seed/make-seed.mjs (로컬 개발용 예시 데이터, 모두 가상)
PRAGMA foreign_keys = OFF;
DELETE FROM rate_limits;
DELETE FROM comments;
DELETE FROM post_likes;
DELETE FROM posts;
DELETE FROM inquiries;
DELETE FROM listings;
DELETE FROM jobs;
DELETE FROM reports;
DELETE FROM objections;
DELETE FROM verifications;
DELETE FROM sessions;
DELETE FROM users;
DELETE FROM sqlite_sequence;
INSERT INTO users (id, email, pw_hash, pw_salt, role, agreed_at) VALUES (1, 'admin@budongpan.test', 'c63dd04e499976f4c475828b1336e29467d865b2f1b16f496b45102b7da5671a', 'seedsalt100000000000000000000000', 'admin', '2026-12-01 00:00:00');
INSERT INTO users (id, email, pw_hash, pw_salt, role, agreed_at, lounge_industry, lounge_years, lounge_verified_at, broker_verified_at, broker_office, broker_reg_no, broker_name, broker_phone, broker_address) VALUES (2, 'broker@budongpan.test', '22367b426a92758bc11844d06acea78ed1c340b8a2560b66c164bdf8895e22e7', 'seedsalt200000000000000000000000', 'user', '2026-12-01 00:00:00', 'building', 'y7', '2026-12-01 00:00:00', '2026-12-01 00:00:00', '강남빌딩중개(예시)', '11680-2019-00123', '김예시', '02-555-0100', '서울 강남구 테헤란로 000');
INSERT INTO users (id, email, pw_hash, pw_salt, role, agreed_at, lounge_industry, lounge_years, lounge_verified_at) VALUES (3, 'member@budongpan.test', 'beb5964bb1d6c3458228485b02c8129a986092b8232c0b6880a05ba4635987da', 'seedsalt300000000000000000000000', 'user', '2026-12-01 00:00:00', 'development', 'y4', '2026-12-01 00:00:00');
INSERT INTO users (id, email, pw_hash, pw_salt, role, agreed_at, recruiter_verified_at, recruiter_company, recruiter_biz_no) VALUES (4, 'hr@budongpan.test', '2c8ffb8fb05314f7bc1036fb6e953480e05196f0f1dc6e5c83979dafe6db4ce6', 'seedsalt400000000000000000000000', 'user', '2026-12-01 00:00:00', '2026-12-01 00:00:00', '예시중개법인 주식회사', '220-81-62517');
INSERT INTO users (id, email, pw_hash, pw_salt, role, agreed_at, lounge_industry, lounge_years, lounge_verified_at, broker_verified_at, broker_office, broker_reg_no, broker_name, broker_phone, broker_address) VALUES (5, 'stay@budongpan.test', '5f176268c312243fc559a6cabe2374d346a0a7d123fbe2dde765ae8b445831cc', 'seedsalt500000000000000000000000', 'user', '2026-12-01 00:00:00', 'stay', 'y1', '2026-12-01 00:00:00', '2026-12-01 00:00:00', '홍대숙박전문공인중개사(예시)', '11440-2021-00456', '이예시', '02-333-0200', '서울 마포구 양화로 000');
INSERT INTO users (id, email, pw_hash, pw_salt, role, agreed_at, lounge_industry, lounge_years, lounge_verified_at) VALUES (6, 'am@budongpan.test', 'fd21283f58ce7213d716119b3aaf1a4c2c5ed7ad6b1e3dcbaf2069c2764dfe2b', 'seedsalt600000000000000000000000', 'user', '2026-12-01 00:00:00', 'am', 'y10', '2026-12-01 00:00:00');
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (2, '역삼역 도보 5분 코너 근생 빌딩', 'building', 'sale', 820000, NULL, 330.6, 1650.2, 7, 1, '1998-06-12', '일반상업지역', '중로각지', '서울 강남구 역삼동 (예시)', 37.5008, 127.0365, 0, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 0);
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (2, '선릉 이면 사옥용 신축 빌딩', 'building', 'sale', 1150000, NULL, 412, 2480.5, 9, 2, '2021-09-30', '제3종일반주거지역', '소로한면', '서울 강남구 대치동 (예시)', 37.5032, 127.0492, 0, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 37);
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (2, '논현동 리모델링 꼬마빌딩', 'building', 'sale', 485000, NULL, 198.3, 612.4, 5, 1, '1991-03-02', '제2종일반주거지역', '세로각지', '서울 강남구 논현동 (예시)', 37.5112, 127.0281, 0, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 74);
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (2, '강남대로변 1층 상가', 'retail', 'monthly', 30000, 1800, NULL, 132.2, 1, 0, '2005-11-20', '일반상업지역', '광대로한면', '서울 서초구 서초동 (예시)', 37.4979, 127.0276, 0, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 111);
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (2, '테헤란로 사무실 한 층 통임대', 'office', 'monthly', 50000, 2600, NULL, 495.8, 1, 0, '2009-04-15', '일반상업지역', '광대로한면', '서울 강남구 삼성동 (예시)', 37.5074, 127.0551, 0, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 148);
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (2, '신사동 가로수길 이면 토지', 'land', 'sale', 380000, NULL, 264.5, NULL, NULL, NULL, NULL, '제2종일반주거지역', '소로한면', '서울 강남구 신사동 (예시)', 37.5205, 127.0228, 0, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 185);
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (2, '성수동 공장 리모델링 부지', 'factory', 'sale', 620000, NULL, 495.9, 760.1, 3, 0, '1988-07-01', '준공업지역', '중로한면', '서울 성동구 성수동2가 (예시)', 37.5446, 127.0557, 0, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 22);
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (5, '홍대입구역 게스트하우스 통건물', 'stay', 'sale', 420000, NULL, 165.3, 528.9, 5, 1, '2012-02-10', '제2종일반주거지역', '세로한면', '서울 마포구 서교동 (예시)', 37.5563, 126.9236, 1, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 59);
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (5, '연남동 호스텔 운영 중 다가구', 'house', 'sale', 295000, NULL, 142.1, 310.4, 4, 1, '2003-08-25', '제1종일반주거지역', '세로각지', '서울 마포구 연남동 (예시)', 37.5622, 126.9254, 1, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 96);
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (5, '명동 비즈니스호텔 매각', 'stay', 'sale', 1680000, NULL, 380.2, 3120.7, 15, 2, '2015-05-30', '일반상업지역', '중로각지', '서울 중구 명동2가 (예시)', 37.5622, 126.985, 1, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 133);
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (5, '종로 한옥 게스트하우스', 'stay', 'sale', 185000, NULL, 120.5, 98.3, 1, 0, '1962-01-01', '제1종일반주거지역', '세로한면', '서울 종로구 계동 (예시)', 37.5815, 126.9868, 1, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 170);
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (5, '을지로 호스텔 임대 (시설 포함)', 'stay', 'monthly', 20000, 900, NULL, 396.7, 2, 0, '1995-10-11', '일반상업지역', '소로한면', '서울 중구 을지로3가 (예시)', 37.566, 126.9917, 1, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 7);
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (5, '합정 상가주택 (숙박 전환 검토용)', 'mixed', 'sale', 330000, NULL, 181.8, 402.5, 4, 1, '1999-12-03', '제2종일반주거지역', '세로각지', '서울 마포구 합정동 (예시)', 37.5497, 126.9137, 0, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 44);
INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (2, '판교 사옥 전세', 'office', 'jeonse', 600000, NULL, NULL, 1322.3, 1, 0, '2016-06-20', '일반상업지역', '중로한면', '경기 성남시 분당구 삼평동 (예시)', 37.4012, 127.1085, 0, '로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.
임대 현황, 수익률 같은 설명이 여기에 들어가요.', 81);
INSERT INTO posts (user_id, lounge, author_industry, author_years, title, body, like_count, views, created_at) VALUES (2, 'building', 'building', 'y7', '요즘 매수자들 대출 문의가 확 줄었네요', '금리 얘기 나오면서 지난달부터 50억 이하 꼬마빌딩 매수 문의가 체감상 반은 줄었어요. 다들 어떠세요? 매도자 호가는 그대로라 갭이 더 벌어지는 느낌입니다.', 14, 182, datetime('now', '-2 hours'));
INSERT INTO posts (user_id, lounge, author_industry, author_years, title, body, like_count, views, created_at) VALUES (3, 'building', 'development', 'y4', '시행 쪽에서 보는 이면 꼬마빌딩 매입 기준', '저희는 요즘 대지 60평 이상, 4m 이상 도로 두 면 접한 코너만 봐요. 용적률 이득 없으면 바로 패스합니다. 중개사분들 이런 물건 있으면 연락 많이 주세요 ㅎㅎ', 8, 104, datetime('now', '-9 hours'));
INSERT INTO posts (user_id, lounge, author_industry, author_years, title, body, like_count, views, created_at) VALUES (6, 'building', 'am', 'y10', '운용사가 중소형 빌딩 안 사는 진짜 이유', '결국 규모의 경제예요. 300억 이하는 실사·관리 비용 대비 운용보수가 안 나와서 내부 심의에서 잘 안 넘어갑니다. 그래서 그 구간은 개인·법인 실수요자 시장이에요.', 21, 273, datetime('now', '-16 hours'));
INSERT INTO posts (user_id, lounge, author_industry, author_years, title, body, like_count, views, created_at) VALUES (2, 'building', 'building', 'y7', '공동중개 수수료 배분 다들 어떻게 하세요?', '매도 측 5 : 매수 측 5가 원칙이긴 한데, 물건 작업 오래 한 쪽이 6 가져가는 경우도 많더라고요. 분쟁 안 나는 깔끔한 방법 있으면 공유 부탁드려요.', 6, 78, datetime('now', '-23 hours'));
INSERT INTO posts (user_id, lounge, author_industry, author_years, title, body, like_count, views, created_at) VALUES (5, 'stay', 'stay', 'y1', '외국인관광 도시민박업 지정 받으려면 실거주 필수인가요?', '연남동 다가구로 호스텔 하려는 손님이 계신데, 도시민박업은 실거주 요건이 있다고 들었어요. 법인 명의로는 아예 안 되는 건지 경험 있으신 분 계실까요?', 11, 143, datetime('now', '-30 hours'));
INSERT INTO posts (user_id, lounge, author_industry, author_years, title, body, like_count, views, created_at) VALUES (5, 'stay', 'stay', 'y1', '명동·을지로 호스텔 매물 가격 다시 오르는 중', '관광객이 회복되면서 매도자들이 작년보다 호가를 10~15% 올렸어요. 객실당 가격으로 보면 아직 2019년보다는 낮은 편입니다.', 17, 221, datetime('now', '-37 hours'));
INSERT INTO posts (user_id, lounge, author_industry, author_years, title, body, like_count, views, created_at) VALUES (3, 'development', 'development', 'y4', 'PF 브릿지 금리 요즘 어느 정도 받으세요?', '지방은 거의 막혔고 서울도 9% 아래는 보기 힘들다는 얘기가 많네요. 신탁사 책준 조건도 까다로워졌고요.', 5, 65, datetime('now', '-44 hours'));
INSERT INTO posts (user_id, lounge, author_industry, author_years, title, body, like_count, views, created_at) VALUES (6, 'am', 'am', 'y10', '리츠 공모 시장 내년 전망', '금리 인하 사이클이면 배당 리츠 수요가 다시 붙을 거라 보지만, 오피스 공실률이 관건이에요. 강남권은 여전히 3%대라 괜찮은 편입니다.', 9, 117, datetime('now', '-51 hours'));
INSERT INTO posts (user_id, lounge, author_industry, author_years, title, body, like_count, views, created_at) VALUES (2, 'free', 'building', 'y7', '중개 10년차인데 요즘 신입 교육이 제일 힘드네요', '실무는 결국 현장에서 배워야 하는데 요즘 친구들은 매뉴얼부터 원하더라고요. 다들 신입 교육 자료 어떻게 만드세요?', 3, 39, datetime('now', '-58 hours'));
INSERT INTO comments (post_id, user_id, author_industry, author_years, body) VALUES (1, 3, 'development', 'y4', '저희도 체감상 비슷해요. 매수 대기자는 많은데 다들 가격 조정 기다리는 중.');
INSERT INTO comments (post_id, user_id, author_industry, author_years, body) VALUES (1, 6, 'am', 'y10', '법인 매수자는 오히려 지금이 기회라고 보는 쪽도 있어요.');
INSERT INTO comments (post_id, user_id, author_industry, author_years, body) VALUES (1, 2, 'building', 'y7', '맞아요, 법인 쪽은 꾸준하더라고요.');
INSERT INTO comments (post_id, user_id, author_industry, author_years, body) VALUES (5, 2, 'building', 'y7', '도시민박업은 실거주 요건 있어서 법인은 어렵고, 숙박업(일반)으로 가려면 용도변경 검토해야 해요.');
INSERT INTO comments (post_id, user_id, author_industry, author_years, body) VALUES (3, 3, 'development', 'y4', '300억 이하 구간이 개인 시장인 건 정말 체감됩니다.');
UPDATE posts SET comment_count = (SELECT COUNT(*) FROM comments WHERE comments.post_id = posts.id);
INSERT INTO jobs (company_id, company_name, industry, role, employment_type, title, location, salary, experience, description, apply_email) VALUES (4, '예시중개법인 주식회사', 'building', 'broker', 'commission', '빌딩 매매 중개 컨설턴트 (경력 무관)', '서울 강남구', '기본급 + 성과급', '신입·경력', '빌딩 매매 중개 컨설턴트를 뽑아요.

하는 일: 매도·매수 고객 상담, 물건 작업, 현장 답사
자격: 공인중개사 자격 우대

(로컬 개발용 가상 공고예요)', 'recruit@example.com');
INSERT INTO jobs (company_id, company_name, industry, role, employment_type, title, location, salary, experience, description, apply_email) VALUES (4, '예시중개법인 주식회사', 'building', 'assistant', 'full', '중개보조원 (자료 작성·고객 응대)', '서울 강남구', '연 3,200만~', '신입', '매물 자료 작성, 고객 응대 업무를 해요. (가상 공고)', 'recruit@example.com');
INSERT INTO jobs (company_id, company_name, industry, role, employment_type, title, location, salary, experience, description, apply_email) VALUES (4, '예시중개법인 주식회사', 'am', 'am', 'full', '오피스 자산운용역 (AM) 경력', '서울 중구', '회사 내규', '5년 이상', '오피스 자산의 임대·운영 전략을 맡아요. (가상 공고)', 'recruit@example.com');
INSERT INTO jobs (company_id, company_name, industry, role, employment_type, title, location, salary, experience, description, apply_email) VALUES (4, '예시중개법인 주식회사', 'development', 'dev_pm', 'full', '시행 사업관리 PM', '서울 서초구', '협의', '3년 이상', '토지 매입부터 인허가, PF까지 사업관리를 해요. (가상 공고)', 'recruit@example.com');
INSERT INTO jobs (company_id, company_name, industry, role, employment_type, title, location, salary, experience, description, apply_email) VALUES (4, '예시중개법인 주식회사', 'stay', 'stay_ops', 'contract', '호스텔 운영 매니저', '서울 마포구', '월 300만', '1년 이상', '홍대 호스텔 운영 전반을 맡아요. (가상 공고)', 'recruit@example.com');
PRAGMA foreign_keys = ON;
