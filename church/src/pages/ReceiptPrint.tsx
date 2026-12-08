import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { RECEIPT } from "../../shared/constants";
import { api, won } from "../api";

type Item = { id: number; year: number; serial: string; donor_name: string; donor_address: string | null; amount: number; issued_at: string; replaced_by: number | null; rrn: string | null };
type Church = { name: string; biz_no: string | null; address: string | null; rep_name: string | null };

// 소득세법 시행규칙 별지 제45호의2서식 '기부금 영수증' 모양. 브라우저 인쇄(PDF 저장 포함)로 냅니다.
// shortcut: 서식 칸 배치는 기억으로 맞춘 것, 출시 전 국가법령정보센터 최신 서식과 대조
export default function ReceiptPrint() {
  const [sp] = useSearchParams();
  const [data, setData] = useState<{ church: Church; items: Item[] } | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const q = sp.get("id") ? `id=${sp.get("id")}` : `year=${sp.get("year")}`;
    api.get<{ church: Church; items: Item[] }>(`/receipts/print?${q}`).then(setData, (e) => setMsg(e.message));
  }, [sp]);
  if (msg) return <p className="red">{msg}</p>;
  if (!data) return null;
  const { church, items } = data;
  return (
    <>
      <div className="no-print toolbar">
        <button className="primary" onClick={() => print()}>인쇄 / PDF 저장</button>
        <span className="muted">{items.length}장. 주민등록번호가 보이는 화면이에요. 다 쓰면 창을 닫아 주세요.</span>
      </div>
      {items.map((r) => (
        <article key={r.id} className="receipt">
          <p className="small">일련번호 {r.serial}{r.replaced_by && <strong className="red"> (다시 발급되어 쓰지 않는 영수증)</strong>}</p>
          <h1>기 부 금 영 수 증</h1>
          <table>
            <tbody>
              <tr><th colSpan={4}>① 기부자</th></tr>
              <tr><th>성명</th><td>{r.donor_name}</td><th>주민등록번호</th><td>{r.rrn ?? ""}</td></tr>
              <tr><th>주소</th><td colSpan={3}>{r.donor_address ?? ""}</td></tr>
              <tr><th colSpan={4}>② 기부금 단체</th></tr>
              <tr><th>단체명</th><td>{church.name}</td><th>고유번호</th><td>{church.biz_no}</td></tr>
              <tr><th>소재지</th><td colSpan={3}>{church.address}</td></tr>
              <tr><th>근거법령</th><td colSpan={3}>{RECEIPT.basis}</td></tr>
              <tr><th colSpan={4}>③ 기부금 모집처 (언론기관 등)</th></tr>
              <tr><th>단체명</th><td></td><th>사업자등록번호</th><td></td></tr>
            </tbody>
          </table>
          <table>
            <thead>
              <tr><th colSpan={6}>④ 기부내용</th></tr>
              <tr><th>유형</th><th>코드</th><th>구분</th><th>연월일</th><th>내용</th><th>금액</th></tr>
            </thead>
            <tbody>
              <tr>
                <td>{RECEIPT.kind}</td><td>{RECEIPT.code}</td><td>금전</td>
                <td>{r.year}.01.01 ~ {r.year}.12.31</td><td>헌금</td><td className="num">{won(r.amount)}</td>
              </tr>
            </tbody>
          </table>
          <p>「소득세법」 제34조, 「조세특례제한법」 제76조·제88조의4 및 「법인세법」 제24조에 따른 기부금을 위와 같이 기부하였음을 증명하여 주시기 바랍니다.</p>
          <p className="sign">년 &nbsp;&nbsp; 월 &nbsp;&nbsp; 일 &nbsp;&nbsp;&nbsp; 신청인 &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; (서명 또는 인)</p>
          <p>위와 같이 기부금을 기부받았음을 증명합니다.</p>
          <p className="sign">{r.issued_at.slice(0, 4)}년 {Number(r.issued_at.slice(5, 7))}월 {Number(r.issued_at.slice(8, 10))}일 &nbsp;&nbsp;&nbsp; 기부금 수령인 &nbsp; {church.name} 대표 {church.rep_name} &nbsp; (서명 또는 인)</p>
        </article>
      ))}
    </>
  );
}
