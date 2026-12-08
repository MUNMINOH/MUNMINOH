export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

async function call<T>(method: string, path: string, data?: unknown): Promise<T> {
  const res = await fetch("/api" + path, {
    method,
    credentials: "same-origin",
    headers: { "X-Requested-With": "gyojeok", ...(data !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, String(json.error || "error"), String(json.message || "문제가 생겼어요"));
  return json as T;
}

export const api = {
  get: <T>(path: string) => call<T>("GET", path),
  post: <T>(path: string, data: unknown = {}) => call<T>("POST", path, data),
  patch: <T>(path: string, data: unknown) => call<T>("PATCH", path, data),
  put: <T>(path: string, data: unknown) => call<T>("PUT", path, data),
  del: <T>(path: string) => call<T>("DELETE", path),
};

export type Group = { id: number; parent_id: number | null; name: string; sort: number; members: number };
export type Me = {
  user: { id: number; name: string; email: string; role: string } | null;
  church?: { name: string; members: number; freeLimit: number; adminFinance: boolean };
  finance?: boolean; // 헌금·기부금영수증을 볼 수 있나
};
export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

// 그룹 id → "1교구 › 3구역"
export function groupPaths(groups: Group[]): Map<number, string> {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const path = (g: Group): string => (g.parent_id && byId.get(g.parent_id) ? `${path(byId.get(g.parent_id)!)} › ${g.name}` : g.name);
  return new Map(groups.map((g) => [g.id, path(g)]));
}
