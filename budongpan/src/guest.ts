// 비회원 맛보기 한도: 필지 정보는 하루 3곳, 실거래는 3건까지. 로그인하면 제한 없음.
// 기기(브라우저)마다 세는 가벼운 한도예요. 서버 비용이 드는 조회가 아니라(브이월드는 브라우저가 직접 호출) 가입 유도용입니다.
import { kstToday } from "../shared/constants";

export const GUEST_PARCELS_PER_DAY = 3;
export const GUEST_DEALS = 3;
const KEY = "bp_guest_parcels";

function read(): { d: string; n: number } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    return v.d === kstToday() ? { d: v.d, n: Number(v.n) || 0 } : { d: kstToday(), n: 0 };
  } catch {
    return { d: kstToday(), n: 0 };
  }
}

export function guestParcelsLeft(): number {
  return Math.max(0, GUEST_PARCELS_PER_DAY - read().n);
}

// 한 곳 볼 때마다 호출. 남은 횟수가 없으면 false
export function takeGuestParcel(): boolean {
  const s = read();
  if (s.n >= GUEST_PARCELS_PER_DAY) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify({ d: s.d, n: s.n + 1 }));
  } catch {
    /* 저장이 막힌 브라우저는 세지 않음 */
  }
  return true;
}
