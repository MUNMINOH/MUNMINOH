import { formatManwon, pyeong } from "../../shared/constants";
import { api, qs, type Deal } from "../api";
import { JoinPrompt } from "./JoinPrompt";
import { useAsync } from "./ui";

type Res = { configured: boolean; demo?: boolean; months?: number; failedMonths?: number; items: Deal[] };

// 필지 패널 안의 "같은 동네 최근 실거래" (국토부 상업업무용 매매 신고)
export function DealsNearby({ pnu, dong, limit }: { pnu: string; dong: string; limit?: number }) {
  const { data, loading, error } = useAsync(() => api.get<Res>(`/deals${qs({ pnu, dong })}`), [pnu, dong]);
  if (loading) return <div className="small muted">실거래를 불러오는 중…</div>;
  if (error) return <div className="small muted">실거래를 불러오지 못했어요.</div>;
  if (!data?.configured) return <div className="small muted">실거래는 공공데이터포털 키를 연결하면 보여요.</div>;
  const maybe = data.items.filter((d) => d.maybeThis).length;
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className="row between">
        <span className="small bold">{dong} 상업용 건물 실거래 · 최근 {data.months}개월</span>
        <span className="tiny muted">{data.items.length}건</span>
      </div>
      {data.demo && <div className="notice small">개발용 예시 거래예요.</div>}
      {maybe > 0 && <div className="tiny muted">주황색 줄은 일부 가려진 지번이 이 필지 번지와 맞는 거래예요. <b>이 필지 거래일 수도</b> 있지만, 공개 자료만으로는 확정할 수 없어요.</div>}
      {data.items.length === 0 ? (
        <div className="small muted">이 동에는 최근 신고된 건물 거래가 없어요.</div>
      ) : (
        <div>
          {data.items.slice(0, limit ?? 12).map((d, i) => (
            <div key={i} className={`deal ${d.maybeThis ? "maybe" : ""}`}>
              <div className="row between">
                <span className="amt">{formatManwon(d.amount)}</span>
                <span className="tiny muted">{d.date} · 지번 {d.jibun || "-"}</span>
              </div>
              <div className="muted">
                {d.use || "-"} · {d.zone || "-"}
                {d.landArea ? ` · 대지 ${pyeong(d.landArea)}` : ""}
                {d.buildingArea ? ` · 연면적 ${pyeong(d.buildingArea)}` : ""}
                {d.built ? ` · ${d.built}년` : ""}
                {d.buildingArea ? ` · 연면적 평당 ${formatManwon(Math.round(d.amount / (d.buildingArea / 3.305785)))}` : ""}
              </div>
            </div>
          ))}
        </div>
      )}
      {limit !== undefined && data.items.length > limit && (
        <JoinPrompt compact title={`실거래 ${data.items.length}건 중 ${limit}건만 보여요`} desc="가입하면 나머지 거래도 모두 볼 수 있어요." next="/map" />
      )}
      {!!data.failedMonths && <div className="tiny muted">{data.failedMonths}개월 치 자료는 지금 불러오지 못해 빠졌어요.</div>}
      <div className="tiny muted">출처: 국토교통부 실거래가 공개시스템 (계약일 기준, 해제 거래 제외)</div>
    </div>
  );
}
