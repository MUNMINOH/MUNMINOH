import { type ComponentType, lazy as reactLazy } from "react";

// 새로 배포되면 예전 화면 파일 이름이 바뀌어, 열어 둔 창에서 화면을 옮길 때 불러오기가 실패할 수 있어요.
// 그럴 땐 한 번만 새로고침해서 새 파일을 받아요 (같은 창에서 1분 안에 또 실패하면 그대로 오류를 보여 줘요)
export function reloadOnce(): boolean {
  const last = Number(sessionStorage.getItem("bp_reload_at") || 0);
  if (Date.now() - last <= 60_000) return false;
  sessionStorage.setItem("bp_reload_at", String(Date.now()));
  location.reload();
  return true;
}

export function lazy<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return reactLazy(() =>
    load().catch((e) => {
      if (reloadOnce()) return new Promise<{ default: T }>(() => {});
      throw e;
    }),
  );
}
