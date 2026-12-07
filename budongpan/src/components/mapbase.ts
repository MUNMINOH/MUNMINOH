import type { ListingSummary } from "../api";
import { formatManwon } from "../../shared/constants";

export { SEOUL } from "./basemap";

// 지도 위 가격 핀 (지도 화면·첫 화면 공통)
export function pinHtml(l: Pick<ListingSummary, "deal_type" | "price" | "monthly_rent" | "is_stay">, on = false) {
  const label =
    l.deal_type === "sale" ? formatManwon(l.price)
    : l.deal_type === "jeonse" ? `전세 ${formatManwon(l.price)}`
    : `${formatManwon(l.price)}/${formatManwon(l.monthly_rent)}`;
  return `<span class="price-pin${l.is_stay ? " stay" : ""}${on ? " on" : ""}">${label.replace(/</g, "")}</span>`;
}
