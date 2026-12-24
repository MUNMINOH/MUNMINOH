// 댓글 초안: 탭 안에서만 남기고(sessionStorage) 서버로 보내지 않아요. 탭을 닫거나 댓글을 달면 지워져요
const draftKey = (id?: string) => `bp_draft_c_${id}`;
export function readDraft(id?: string) {
  try { return sessionStorage.getItem(draftKey(id)) || ""; } catch { return ""; }
}
export function writeDraft(id: string | undefined, v: string) {
  try {
    if (v) sessionStorage.setItem(draftKey(id), v);
    else sessionStorage.removeItem(draftKey(id));
  } catch { /* 저장소를 못 쓰면 그냥 넘어가요 */ }
}
