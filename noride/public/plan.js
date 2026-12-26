// 왕복 고르기. 화면과 자료 만들기 스크립트가 같이 쓴다.
// 열차 한 줄: [출발분, 도착분, 출발지번호, 도착지번호, 등급번호, 요금, 요일(1 평일|2 주말), 버스면 1]
export function best(c, o) { // 예산 안에서 가장 오래 머무는 왕복. 같으면 싼 쪽.
  const back = c.back.filter(b => b[6] & o.day && b[1] <= 1440).sort((a, b) => b[0] - a[0]); let r = null;
  for (const g of c.go) {
    if (!(g[6] & o.day) || g[0] < o.from) continue;
    for (const b of back) { const stay = b[0] - g[1]; if (stay < o.min || (r && stay < r.stay)) break; const won = g[5] + b[5]; if (won > o.cap) continue; if (!r || stay > r.stay || won < r.won) r = { c, g, b, stay, won }; }
  }
  return r;
}
export function cheapest(c, o) {
  let lo = Infinity; const back = c.back.filter(b => b[6] & o.day && b[1] <= 1440);
  for (const g of c.go) if (g[6] & o.day && g[0] >= o.from) for (const b of back) if (b[0] - g[1] >= o.min) lo = Math.min(lo, g[5] + b[5]);
  return lo;
}
export const hm = t => (t >= 1440 ? '다음 날 ' : '') + String(Math.floor(t / 60) % 24).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
export const won = n => n.toLocaleString('ko-KR') + '원';
export const dur = m => `${Math.floor(m / 60)}시간${m % 60 ? ' ' + m % 60 + '분' : ''}`;
