// 전속 표시: 중개사가 전속중개계약서 + 등기사항전부증명서를 내고 운영자가 확인하면 계약 만료일까지 '전속'이 붙어요.
import { useState } from "react";
import { isExclusive } from "../../shared/constants";
import { api } from "../api";
import { ErrorBox, Modal, useAsync, useToast } from "./ui";

const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,application/pdf";
const dot = (d: string) => d.replace(/-/g, ".");

export function ExclusiveTag({ until }: { until?: string | null }) {
  if (!isExclusive(until)) return null;
  return <span className="ex-tag" title={`전속중개계약서를 운영자가 확인했어요 (${dot(until!)}까지)`}>전속</span>;
}

type Claim = { id: number; status: "pending" | "approved" | "rejected" | "expired"; contract_start: string; contract_end: string; reject_reason: string | null };

// 내 매물 화면: 신청 상태와 신청 버튼
export function ExclusivePanel({ listingId, until }: { listingId: number; until?: string | null }) {
  const { data, reload } = useAsync(() => api.get<{ claim: Claim | null }>(`/listings/${listingId}/exclusive`), [listingId]);
  const [open, setOpen] = useState(false);
  const claim = data?.claim;
  const on = isExclusive(until);
  return (
    <div className="card pad-sm stack" style={{ gap: 8 }}>
      <div className="row between wrap">
        <span className="small">
          <b>전속 표시</b>{" "}
          {on ? <>· <span className="ex-tag">전속</span> {dot(until!)}까지 표시돼요</>
            : claim?.status === "pending" ? "· 운영자가 서류를 확인하고 있어요"
            : claim?.status === "rejected" ? `· 반려: ${claim.reject_reason || ""}`
            : "· 전속중개계약을 맺은 매물이면 서류를 내고 '전속' 표시를 받을 수 있어요"}
        </span>
        {claim?.status !== "pending" && <button className="btn sm" onClick={() => setOpen(true)}>{on ? "계약 갱신 신청" : "전속 표시 신청"}</button>}
      </div>
      {open && <ExclusiveForm listingId={listingId} onClose={() => setOpen(false)} onDone={() => { setOpen(false); reload(); }} />}
    </div>
  );
}

function ExclusiveForm({ listingId, onClose, onDone }: { listingId: number; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ start: "", end: "", confirm: false });
  const [contract, setContract] = useState<File | null>(null);
  const [registry, setRegistry] = useState<File | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("start", f.start);
      fd.set("end", f.end);
      fd.set("confirm", f.confirm ? "1" : "0");
      if (contract) fd.set("contract", contract);
      if (registry) fd.set("registry", registry);
      await api.post(`/listings/${listingId}/exclusive`, fd);
      toast("신청했어요. 운영자가 확인하면 '전속'이 붙어요");
      onDone();
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <h2 style={{ margin: 0 }}>전속 표시 신청</h2>
        <p className="small muted" style={{ margin: 0 }}>
          '전속'은 의뢰인과 전속중개계약을 맺은 매물에만 붙어요. 아래 두 서류로 계약 당사자가 등기부상 소유자인지 확인해요. 서류는 확인이 끝나면 바로 지우고, 확인 전이라도 14일이 지나거나 탈퇴하면 지워요.
        </p>
        <label className="field"><span>전속중개계약서 사본 <span className="hint">양쪽 서명·날인, 의뢰인 이름, 중개대상물 소재지, 유효기간이 보이게. 의뢰인과 소유자의 생년월일·주소·전화번호는 가리고 올려 주세요</span></span>
          <input className="input" type="file" accept={ACCEPT} required onChange={(e) => setContract(e.target.files?.[0] ?? null)} /></label>
        <label className="field"><span>등기사항전부증명서 <span className="hint">발급 1개월 이내, 주민등록번호 뒷자리가 가려진 것</span></span>
          <input className="input" type="file" accept={ACCEPT} required onChange={(e) => setRegistry(e.target.files?.[0] ?? null)} /></label>
        <div className="form-grid">
          <label className="field"><span>계약일(계약서 작성일)</span><input className="input" type="date" required value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></label>
          <label className="field"><span>유효기간 만료일</span><input className="input" type="date" required value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></label>
        </div>
        <label className="check small">
          <input type="checkbox" checked={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.checked })} />
          <span>의뢰인과 전속중개계약을 맺었고, 확인용으로 계약서 사본을 부동판에 낸다는 것을 의뢰인에게 알렸어요. 계약이 해지되면 바로 매물을 고치거나 내릴게요.</span>
        </label>
        <ErrorBox error={err} />
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>취소</button>
          <button className="btn primary" disabled={busy || !f.confirm}>신청하기</button>
        </div>
      </form>
    </Modal>
  );
}
