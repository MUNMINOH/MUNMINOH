import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";

type Log = { id: number; action: string; target: string; note: string; ip: string | null; at: string; actor: string | null; member: string | null };
const ACTION: Record<string, string> = {
  login: "로그인", "church.signup": "교회 가입", "password.change": "비밀번호 변경",
  "member.view": "성도 조회", "member.create": "성도 등록", "member.update": "성도 수정", "member.delete": "성도 삭제",
  "member.export": "교적 내보내기", "member.import": "교적 가져오기",
  "user.create": "사용자 추가", "user.update": "사용자 변경",
  "group.create": "그룹 추가", "group.update": "그룹 변경", "group.delete": "그룹 삭제",
  "offering.add": "헌금 입력", "offering.cancel": "헌금 취소", "offering.summary": "헌금 합계 조회", "finance.settings": "재정 설정 변경",
  "rrn.set": "주민번호 저장", "rrn.delete": "주민번호 삭제",
  "receipt.issue": "영수증 발급", "receipt.print": "영수증 인쇄", "receipt.export": "발급명세 내려받기",
};

export default function Audit() {
  const [items, setItems] = useState<Log[]>([]);
  const [more, setMore] = useState(true);
  const load = async (before?: number) => {
    const r = await api.get<{ items: Log[] }>(`/audit${before ? `?before=${before}` : ""}`);
    setItems((x) => (before ? [...x, ...r.items] : r.items));
    setMore(r.items.length === 100);
  };
  useEffect(() => void load(), []);
  return (
    <section>
      <h2>접속 기록</h2>
      <p className="muted">누가 언제 어떤 성도를 보고·고치고·내보냈는지 남아요. 이 기록은 고치거나 지울 수 없어요.</p>
      <table>
        <thead><tr><th>시각 (UTC)</th><th>누가</th><th>무엇을</th><th>대상</th><th>내용</th></tr></thead>
        <tbody>
          {items.map((l) => (
            <tr key={l.id}>
              <td className="small">{l.at}</td>
              <td>{l.actor}</td>
              <td>{ACTION[l.action] ?? l.action}</td>
              <td>{l.member ? <Link to={`/members/${l.target}`}>{l.member}</Link> : l.target}</td>
              <td className="small">{l.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {more && items.length > 0 && <button onClick={() => load(items[items.length - 1].id)}>더 보기</button>}
    </section>
  );
}
