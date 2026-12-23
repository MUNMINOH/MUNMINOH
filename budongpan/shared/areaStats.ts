// 동네 숫자 자료 모양 (금액·평당가 만원, 면적 ㎡, 공실률 %, 임대료 천원/㎡)
type Rent = { vac: number; rent: number | null };
export type AreaItem = {
  gu: string; n: number; land: number | null;
  recent: { date: string; dong: string; use: string; land: number | null; floor: number | null; amount: number }[];
  rent: { name: string; mid?: Rent; small?: Rent; office?: Rent }[];
};
export type AreaStats = { area: string; asOf: string; months: string[]; shareOut: boolean; rentLabel: string; items: AreaItem[] };
export type AreaData = Omit<AreaStats, "items" | "area"> & { areas: Record<string, AreaItem[]> };
