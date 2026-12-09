import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { RECEIPT } from "../../shared/constants";
import { api, won } from "../api";

type Item = {
  id: number; year: number; serial: string; donor_name: string; donor_address: string | null; amount: number; rrn: string | null;
  church_name: string; church_biz_no: string; church_address: string | null; church_rep: string | null; basis: string;
  issued_at: string; replaced_by: number | null; voided_at: string | null;
};

// 소득세법 시행규칙 별지 제45호의2서식 '기부금 영수증'(2026. 1. 2. 개정) 모양. 브라우저 인쇄(PDF 저장 포함)로 냅니다.
// 교회 정보·기부자·주민번호는 발급 당시 값입니다.
// shortcut: 연월일 칸을 한 해 기간으로 한 줄에 씀, 국세청이 달별·건별 기재를 요구하면 줄을 나눔
export default function ReceiptPrint() {
  const [sp] = useSearchParams();
  const [items, setItems] = useState<Item[] | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const q = sp.get("id") ? `id=${sp.get("id")}` : `year=${sp.get("year")}`;
    api.get<{ items: Item[] }>(`/receipts/print?${q}`).then((r) => setItems(r.items), (e) => setMsg(e.message));
  }, [sp]);
  if (msg) return <p className="red">{msg}</p>;
  if (!items) return null;
  const ymd = (s: string) => `${s.slice(0, 4)}년 ${Number(s.slice(5, 7))}월 ${Number(s.slice(8, 10))}일`;
  return (
    <>
      <div className="no-print toolbar">
        <button className="primary" onClick={() => print()}>인쇄 / PDF 저장</button>
        <span className="muted">{items.length}장. 주민등록번호가 보이는 화면이에요. 다 쓰면 창을 닫아 주세요.</span>
      </div>
      {items.map((r) => (
        <article key={r.id} className="receipt">
          <p className="small">
            일련번호 {r.serial}
            {r.replaced_by && <strong className="red"> (다시 발급되어 쓰지 않는 영수증)</strong>}
            {r.voided_at && <strong className="red"> (무효: 헌금 취소)</strong>}
          </p>
          <h1>기 부 금 영 수 증</h1>
          <table>
            <tbody>
              <tr><th colSpan={4}>① 기부자</th></tr>
              <tr><th>성명(법인명)</th><td>{r.donor_name}</td><th>주민등록번호(사업자등록번호)</th><td>{r.rrn ?? ""}</td></tr>
              <tr><th>주소(소재지)</th><td colSpan={3}>{r.donor_address ?? ""}</td></tr>
              <tr><th colSpan={4}>② 기부금 단체</th></tr>
              <tr><th>단체명</th><td>{r.church_name}</td><th>사업자등록번호(고유번호)</th><td>{r.church_biz_no}</td></tr>
              <tr><th>소재지</th><td colSpan={3}>{r.church_address}</td></tr>
              <tr><th>기부금공제대상 기부금단체 근거법령</th><td colSpan={3}>{r.basis}</td></tr>
              <tr><th colSpan={4}>③ 기부금 모집처 (언론기관 등)</th></tr>
              <tr><th>단체명</th><td></td><th>사업자등록번호</th><td></td></tr>
              <tr><th>소재지</th><td colSpan={3}></td></tr>
            </tbody>
          </table>
          <table>
            <thead>
              <tr><th colSpan={5}>④ 기부내용</th></tr>
              <tr><th>코드</th><th>구분 (금전 또는 현물)</th><th>연월일</th><th>내용 (품명·수량·단가)</th><th>금액</th></tr>
            </thead>
            <tbody>
              <tr><td>{RECEIPT.code}</td><td>금전</td><td>{r.year}.01.01 ~ {r.year}.12.31</td><td></td><td className="num">{won(r.amount)}</td></tr>
            </tbody>
          </table>
          <p>「소득세법」 제34조, 「조세특례제한법」 제58조·제76조·제88조의4 및 「법인세법」 제24조에 따른 기부금을 위와 같이 기부하였음을 증명하여 주시기 바랍니다.</p>
          <p className="sign">년 &nbsp;&nbsp; 월 &nbsp;&nbsp; 일 &nbsp;&nbsp;&nbsp; 신청인 &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; (서명 또는 인)</p>
          <p>위와 같이 기부금을 기부받았음을 증명합니다.</p>
          <p className="sign">{ymd(r.issued_at)} &nbsp;&nbsp;&nbsp; 기부금 수령인 &nbsp; {r.church_name} 대표 {r.church_rep} &nbsp; (서명 또는 인)</p>
        </article>
      ))}
    </>
  );
}
