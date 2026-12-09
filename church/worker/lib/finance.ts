import { requireUser } from "./auth";
import { type C, type User, fail } from "./util";

// 헌금·기부금영수증은 재정 담당만. 관리자는 교회가 '관리자도 보기'를 켰을 때만.
export async function canFinance(c: C, u: User): Promise<boolean> {
  if (u.role === "finance") return true;
  if (u.role !== "admin") return false;
  const row = await c.env.DB.prepare("SELECT admin_finance FROM churches WHERE id = ?").bind(u.church_id).first<{ admin_finance: number }>();
  return !!row?.admin_finance;
}
export async function requireFinance(c: C): Promise<User> {
  const u = requireUser(c);
  if (!(await canFinance(c, u))) fail(403, "finance_only", "재정 담당만 볼 수 있어요");
  return u;
}

// 주민등록번호 암호화: AES-GCM, 교회·성도 번호를 추가 인증 데이터로 묶습니다.
async function key(c: C) {
  const raw = c.env.RRN_KEY ? Uint8Array.from(atob(c.env.RRN_KEY), (ch) => ch.charCodeAt(0)) : null;
  if (raw?.length !== 32) fail(500, "no_rrn_key", "주민등록번호 암호화 키가 설정되지 않았어요. 운영자에게 알려 주세요");
  return crypto.subtle.importKey("raw", raw!, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const b64 = (a: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(a)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));
const aad = (churchId: number, memberId: number) => new TextEncoder().encode(`rrn:${churchId}:${memberId}`);

export async function encryptRrn(c: C, churchId: number, memberId: number, rrn: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(churchId, memberId) }, await key(c), new TextEncoder().encode(rrn));
  return `v1.${b64(iv)}.${b64(ct)}`; // v1: 키 버전 (키를 바꿔야 할 때 옛 번호와 구분)
}
export async function decryptRrn(c: C, churchId: number, memberId: number, enc: string): Promise<string> {
  const [ver, iv, ct] = enc.split(".");
  if (ver !== "v1") fail(500, "rrn_decrypt", "주민등록번호를 읽지 못했어요. 운영자에게 알려 주세요");
  const k = await key(c);
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv), additionalData: aad(churchId, memberId) }, k, unb64(ct));
    return new TextDecoder().decode(pt);
  } catch {
    return fail(500, "rrn_decrypt", "주민등록번호를 읽지 못했어요. 운영자에게 알려 주세요");
  }
}
