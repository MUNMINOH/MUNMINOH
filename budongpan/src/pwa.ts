import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "./api";

// 홈 화면 앱(PWA)·안드로이드 앱 공통: 서비스 워커 등록, 설치 안내, 푸시 알림 켜고 끄기

export function registerSW() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

// ── 기기·실행 방식 ──
const ua = () => navigator.userAgent;
export const isIOS = () => /iPhone|iPad|iPod/i.test(ua()) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isAndroid = () => /Android/i.test(ua());
// 홈 화면에서 연 앱(PWA) 또는 안드로이드 앱(TWA) 안인지
export const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
export const deviceKind = (): "android" | "ios" | "desktop" => (isAndroid() ? "android" : isIOS() ? "ios" : "desktop");

// ── 설치(크롬 계열은 설치 창을 띄울 수 있어요) ──
type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let deferred: BIP | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BIP;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    emit();
  });
}
export function useInstallPrompt() {
  const can = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => !!deferred,
    () => false,
  );
  const install = async () => {
    if (!deferred) return false;
    await deferred.prompt();
    const r = await deferred.userChoice;
    deferred = null;
    emit();
    return r.outcome === "accepted";
  };
  return { canPrompt: can, install };
}

// ── 푸시 알림 ──
export type PushState = "unsupported" | "needs-install" | "denied" | "off" | "on";

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;

async function registration() {
  if (!("serviceWorker" in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
}

export async function pushState(): Promise<PushState> {
  // 아이폰은 홈 화면에 추가한 앱에서만 알림을 받을 수 있어요 (iOS 16.4+)
  if (isIOS() && !isStandalone()) return "needs-install";
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

const toBytes = (b64: string) => {
  const t = b64.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(t + "=".repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));
};

export async function enablePush(): Promise<PushState> {
  if (!pushSupported()) return isIOS() && !isStandalone() ? "needs-install" : "unsupported";
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "denied" : "off";
  const reg = await navigator.serviceWorker.ready;
  const { key } = await api.get<{ key: string }>("/push/key");
  let sub = await reg.pushManager.getSubscription();
  // 서버 열쇠가 바뀌었으면 새로 구독해요
  const cur = sub?.options.applicationServerKey;
  if (sub && cur && btoa(String.fromCharCode(...new Uint8Array(cur))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") !== key) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
  const j = sub.toJSON();
  await api.post("/push/subscribe", { endpoint: j.endpoint, keys: j.keys, device: deviceKind() });
  return "on";
}

// 이 기기에서 끄기 (로그아웃할 때도 불러서, 다음 사람에게 내 알림이 안 가게 해요)
export async function disablePush() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    await api.post("/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  } catch {
    /* 무시 */
  }
}

export function usePushState() {
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    pushState().then(setState, () => setState("unsupported"));
  }, []);
  return [state, setState] as const;
}

// ── 안 읽은 알림 수 (화면이 보일 때 1분마다) ──
let unread = 0;
const unreadSubs = new Set<() => void>();
export async function refreshUnread() {
  try {
    const r = await api.get<{ unread: number }>("/notifications/unread");
    if (r.unread !== unread) {
      unread = r.unread;
      unreadSubs.forEach((f) => f());
    }
  } catch {
    /* 무시 */
  }
}
export function setUnread(n: number) {
  unread = n;
  unreadSubs.forEach((f) => f());
}
export function useUnread(active: boolean) {
  const n = useSyncExternalStore(
    (f) => (unreadSubs.add(f), () => unreadSubs.delete(f)),
    () => unread,
    () => 0,
  );
  useEffect(() => {
    if (!active) return;
    refreshUnread();
    const t = setInterval(() => document.visibilityState === "visible" && refreshUnread(), 60_000);
    const vis = () => document.visibilityState === "visible" && refreshUnread();
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [active]);
  return active ? n : 0;
}
