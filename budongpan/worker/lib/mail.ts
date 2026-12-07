import type { Env } from "./util";

// 인증번호 메일 보내기. RESEND_API_KEY 가 있으면 Resend 로 보내고,
// 없으면 보내지 않고 false 를 돌려줍니다 (개발 모드에서는 화면에 번호를 대신 보여 줌).
export async function sendMail(env: Env, to: string, subject: string, text: string): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM || `${env.APP_NAME} <no-reply@budongpan.com>`, to: [to], subject, text }),
  });
  if (!res.ok) {
    console.log("메일 발송 실패", res.status, await res.text());
    return false;
  }
  return true;
}
