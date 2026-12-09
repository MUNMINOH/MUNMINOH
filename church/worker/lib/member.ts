import { MEMBER_FIELDS, type MemberField, STATUSES } from "../../shared/constants";
import { chosung, normDate, normGender, normPhone, normStatus, phoneTail } from "../../shared/normalize";
import { fail, str } from "./util";

export type MemberRow = Partial<Record<MemberField, string | null>>;

const MAX: Record<MemberField, number> = {
  name: 40, gender: 4, birth: 20, phone: 30, address: 200, email: 120, office: 30, status: 10,
  registered_on: 20, baptized_on: 20, prev_church: 60, relation: 20, memo: 2000,
};
const DATES: MemberField[] = ["birth", "registered_on", "baptized_on"];

// 입력(화면·엑셀)을 저장할 모양으로 다듬습니다. 들어온 항목만 돌려줍니다 (없는 항목은 건드리지 않음).
// 형식이 틀린 값은 오류 대신 warnings 에 적고 비워 둡니다 — 엑셀 3,000줄 중 날짜 하나 때문에 가져오기가 멈추지 않게.
export function cleanMember(input: Record<string, unknown>, { partial = false } = {}) {
  const out: MemberRow = {};
  const warnings: string[] = [];
  for (const { id, label } of MEMBER_FIELDS) {
    if (!(id in input)) continue;
    let v: string | null = str(input[id], MAX[id] * 4, { name: label }) || null; // 다듬기 전 원본은 넉넉히 받고
    if (v && DATES.includes(id)) {
      const d = normDate(v);
      if (!d) warnings.push(`${label} '${v}' 형식을 알 수 없어 비웠어요`);
      v = d;
    } else if (v && id === "phone") v = normPhone(v) || null;
    else if (v && id === "gender") {
      const g = normGender(v);
      if (!g) warnings.push(`성별 '${v}'을 알 수 없어 비웠어요`);
      v = g;
    } else if (v && id === "status") {
      const s = normStatus(v);
      if (!s) warnings.push(`상태 '${v}'을 알 수 없어 '재적'으로 두었어요`);
      v = s ?? "재적";
    } else if (v && id === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
      warnings.push(`이메일 '${v}' 형식이 맞지 않아 비웠어요`);
      v = null;
    }
    if (v && v.length > MAX[id]) fail(400, "too_long", `${label}은(는) ${MAX[id]}자까지 쓸 수 있어요`);
    out[id] = v;
  }
  if (!partial && !out.name) fail(400, "required", "이름을 입력해 주세요");
  if ("name" in out && !out.name) fail(400, "required", "이름은 비울 수 없어요");
  if (out.status === null) out.status = "재적";
  if (out.status && !(STATUSES as readonly string[]).includes(out.status)) fail(400, "bad_status", "상태를 골라 주세요");
  return { row: out, warnings };
}

// 저장할 열과 값 (검색용 초성·전화 뒷자리 포함)
export function dbValues(row: MemberRow): Record<string, string | null> {
  const v: Record<string, string | null> = { ...row };
  if (row.name) v.name_cho = chosung(row.name);
  if ("phone" in row) v.phone_tail = row.phone ? phoneTail(row.phone) : null;
  return v;
}
