import type { Geometry } from "geojson";

// API 호출. 쓰기 요청에는 CSRF 방지 헤더를 붙입니다.
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public data: Record<string, unknown> = {}) {
    super(message);
  }
}

async function call<T>(method: string, path: string, data?: unknown): Promise<T> {
  const isForm = data instanceof FormData;
  const res = await fetch("/api" + path, {
    method,
    credentials: "same-origin",
    headers: {
      "X-Requested-With": "budongpan",
      ...(data && !isForm ? { "Content-Type": "application/json" } : {}),
    },
    body: data === undefined ? undefined : isForm ? data : JSON.stringify(data),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(res.status, String(json.error || "error"), String(json.message || "문제가 생겼어요"), json);
  }
  return json as T;
}

export const api = {
  get: <T>(path: string) => call<T>("GET", path),
  post: <T>(path: string, data: unknown = {}) => call<T>("POST", path, data),
  put: <T>(path: string, data: unknown) => call<T>("PUT", path, data),
  patch: <T>(path: string, data: unknown) => call<T>("PATCH", path, data),
  del: <T>(path: string) => call<T>("DELETE", path),
};

export function qs(params: Record<string, string | number | boolean | null | undefined | string[]>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "" || v === false) continue;
    if (Array.isArray(v)) {
      if (v.length) p.set(k, v.join(","));
    } else p.set(k, v === true ? "1" : String(v));
  }
  const s = p.toString();
  return s ? "?" + s : "";
}

// 타입
export type Me = {
  id: number;
  email: string | null; // 소셜 로그인이 이메일을 주지 않은 계정은 null
  isAdmin: boolean;
  lounge: { industry: string; years: string } | null;
  broker: { office: string; regNo: string; name: string; phone: string; address: string } | null;
  recruiter: { company: string } | null;
  owner: { property: string } | null;
  earlyBird?: boolean;
  kakao?: boolean;
  google?: boolean;
  hasPassword?: boolean;
  restrictedUntil?: string | null; // 운영정책 위반으로 글쓰기 제한 중이면 끝나는 시각 (영구는 9999-12-31)
};

export type Config = { appName: string; loungePublicRead: boolean; vworldKey: string | null; devMode: boolean; jobsOpen?: boolean; marketOpen?: boolean; mailEnabled?: boolean; kakaoLogin?: boolean; googleLogin?: boolean; kakaoMapKey?: string | null; androidAppUrl?: string | null };

export type ListingSummary = {
  id: number;
  title: string;
  property_type: string;
  deal_type: string;
  price: number;
  monthly_rent: number | null;
  land_area: number | null;
  floor_area: number | null;
  floors_above?: number | null;
  floors_below?: number | null;
  approval_date?: string | null;
  zoning?: string | null;
  address: string;
  lat: number;
  lng: number;
  is_stay: number;
  seller_kind?: "broker" | "owner";
  exclusive_until?: string | null;
  status?: string;
  broker_office?: string;
  created_at?: string;
};

export type Listing = ListingSummary & {
  road: string | null;
  pnu: string | null;
  description: string;
  broker_office: string;
  broker_reg_no: string;
  broker_name: string;
  broker_phone: string;
  broker_address: string;
  owner_verified_at?: string | null;
  review_note?: string | null;
  views?: number;
  call_clicks?: number;
  updated_at: string;
};

export type PostSummary = {
  id: number;
  lounge: string;
  area?: string | null;
  tag?: string | null;
  solved?: number | boolean;
  title: string;
  excerpt?: string;
  author_industry: string;
  author_years: string;
  views: number;
  comment_count: number;
  like_count: number;
  created_at: string;
};

export type JobSummary = {
  id: number;
  company_name: string;
  industry?: string;
  role: string;
  employment_type: string;
  title: string;
  location: string;
  salary?: string;
  experience?: string;
  deadline: string | null;
  status?: string;
  created_at: string;
};

export type Parcel = {
  configured: boolean;
  demo?: boolean;
  notFound?: boolean;
  pnu?: string;
  address?: string;
  dong?: string;
  jimok?: string | null;
  area?: number | null;
  areaApprox?: boolean; // 경계 좌표로 계산한 대략의 면적
  zoning?: string | null;
  zoning2?: string | null;
  road?: string | null;
  landUse?: string | null;
  officialPrice?: number | null;
  officialYear?: string | null;
  buildings?: { name: string; use: string; totalArea: number | null; floorsAbove: number | null; floorsBelow: number | null; approved: string }[];
  geometry?: Geometry;
  errors?: string[];
};

export type Deal = {
  date: string; dong: string; jibun: string; amount: number; landArea: number | null; buildingArea: number | null;
  use: string; zone: string; built: string; floor: string; type: string; maybeThis: boolean;
};
