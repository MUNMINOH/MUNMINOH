// 동네 이야기 위의 '이 동네 숫자': 최근 건물 매매와 상권 공실률 (자료가 없는 동네는 칸을 숨겨요)
import type { AreaStats } from "../../shared/areaStats";
import { formatManwon, pyeong } from "../../shared/constants";
import { api, qs } from "../api";
import { useAsync } from "./ui";

const KINDS = [["mid", "중대형 상가"], ["small", "소규모 상가"], ["office", "오피스"]] as const;
const ym = (m: string) => `${m.slice(0, 4)}년 ${Number(m.slice(4))}월`;
const perPyeong = (v: number) => `${((v * 3.3058) / 10).toFixed(1)}만`; // 천원/㎡ → 만원/3.3㎡

export function AreaNumbers({ area }: { area: string }) {
  const { data } = useAsync(() => api.get<{ stats: AreaStats | null }>(`/lounge/area-stats${qs({ area })}`), [area]);
  const s = data?.stats;
  if (!s) return null;
  const period = `${ym(s.months[0])}~${ym(s.months[s.months.length - 1])}`; // 접어 둬도 언제 거래인지는 보이게
  const hasRent = s.items.some((x) => x.rent.length > 0);
  return (
    <section className="card stack area-num">
      <h2>이 동네 숫자</h2>
      {s.items.map((x) => (
        <div key={x.gu} className="stack">
          <h3>서울 {x.gu} {s.area}</h3>
          <dl className="an-kpi">
            <div><dt>상업·업무용 건물 매매</dt><dd>{x.n}건</dd></div>
            <div><dt>대지 3.3㎡당 매매가 중간값</dt><dd>{x.land ? formatManwon(x.land) : "거래 적음"}</dd></div>
          </dl>
          {/* 글이 먼저 보이게 자세한 숫자는 접어 둬요 */}
          <details>
            <summary>{[x.recent.length > 0 && "최근 거래", x.rent.length > 0 && "주변 상권 공실률·임대료"].filter(Boolean).join(", ")} 보기</summary>
            {x.recent.length > 0 && (
              <ul className="an-list" aria-label="최근 건물 매매">
                {x.recent.map((r, i) => (
                  <li key={i}>
                    <span>{r.date} · {r.dong} · {r.use || "용도 미상"}<br /><span className="muted">대지 {pyeong(r.land)} · 연면적 {pyeong(r.floor)}</span></span>
                    <b>{formatManwon(r.amount)}</b>
                  </li>
                ))}
              </ul>
            )}
            {x.rent.length > 0 && (
              <table className="table an-rent" aria-label="주변 상권 공실률과 임대료">
                <thead><tr><th scope="col">주변 상권</th><th scope="col">공실률</th><th scope="col">월 임대료 (3.3㎡)</th></tr></thead>
                <tbody>
                  {x.rent.flatMap((a) => KINDS.map(([k, label]) => a[k]?.vac != null && (
                    <tr key={a.name + k}>
                      <td>{a.name} <span className="muted">{label}</span></td>
                      <td>{a[k].vac.toFixed(1)}%</td>
                      <td>{a[k].rent != null ? `약 ${perPyeong(a[k].rent)}` : "-"}</td>
                    </tr>
                  )))}
                </tbody>
              </table>
            )}
          </details>
        </div>
      ))}
      <details className="an-src">
        <summary>{period} · 출처: 국토교통부 실거래{hasRent && ", 한국부동산원"} · 기준 보기</summary>
        <p className="tiny muted">
        매매: 국토교통부 상업업무용 실거래 신고, {period} 계약분{s.asOf && ` (${s.asOf.replaceAll("-", ".")} 수집)`}. 주택과 상가 호실 거래는 뺐어요. {s.shareOut ? "일부 지분만 판 거래도 뺐어요." : "일부 달에는 지분만 판 거래가 섞여 있을 수 있어요."} 3.3㎡당 값은 건물값까지 포함한 거래금액을 대지면적으로 나눈 값이에요. 최근 달은 신고가 더 들어와 늘어날 수 있어요.{" "}
        {hasRent && <>공실률·임대료: 한국부동산원 상업용부동산 임대동향조사 {s.rentLabel}, 표본 건물 조사값. 임대료는 상가 1층, 오피스 3층 이상 기준이라 서로 바로 비교하기 어려워요. 상권 경계는 동 경계와 달라요.</>}
        </p>
      </details>
    </section>
  );
}
