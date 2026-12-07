import { useEffect, useState, useSyncExternalStore, type MouseEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { Icon, useToast } from "./ui";

// 관심 매물: 로그인한 사람이 담은 매물 번호를 앱 전체가 하나로 나눠 씁니다.
// 지도 목록·홈 카드·상세 화면 어디서 누르든 같은 매물의 하트가 함께 바뀌어요.
type State = { uid: number; ids: Set<number> };
const EMPTY = new Set<number>();
let state: State = { uid: 0, ids: EMPTY };
let loadingFor = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

function load(uid: number) {
  if (loadingFor === uid || state.uid === uid) return;
  loadingFor = uid;
  api
    .get<{ ids: number[] }>("/listings/favorites/ids")
    .then((r) => {
      if (loadingFor !== uid) return;
      state = { uid, ids: new Set(r.ids) };
      emit();
    })
    .catch(() => {
      if (loadingFor === uid) loadingFor = 0;
    });
}

function setFav(id: number, on: boolean) {
  const ids = new Set(state.ids);
  if (on) ids.add(id);
  else ids.delete(id);
  state = { ...state, ids };
  emit();
}

export function useFavIds(): Set<number> {
  const { me } = useAuth();
  const uid = me?.id ?? 0;
  useEffect(() => {
    if (uid) load(uid);
    else if (state.uid || loadingFor) {
      loadingFor = 0;
      state = { uid: 0, ids: EMPTY };
      emit();
    }
  }, [uid]);
  const s = useSyncExternalStore(subscribe, () => state);
  return uid && s.uid === uid ? s.ids : EMPTY;
}

// variant "icon": 카드 위에 얹는 동그란 하트 / "text": 상세 화면의 "관심" 버튼
export function FavHeart({ id, variant = "icon", className = "" }: { id: number; variant?: "icon" | "text"; className?: string }) {
  const { me } = useAuth();
  const ids = useFavIds();
  const on = ids.has(id);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();

  const click = async (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!me) {
      toast("로그인하면 관심 매물로 모아 볼 수 있어요");
      nav(`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`);
      return;
    }
    if (busy) return;
    setBusy(true);
    setFav(id, !on); // 먼저 바꿔 보여 주고, 실패하면 되돌려요
    try {
      const r = await api.post<{ favorited: boolean }>(`/listings/${id}/favorite`);
      setFav(id, r.favorited);
      toast(r.favorited ? "관심 매물에 담았어요 (내 정보 → 관심 매물)" : "관심 매물에서 뺐어요");
    } catch (err) {
      setFav(id, on);
      toast(err instanceof Error ? err.message : "잠시 뒤 다시 해 주세요");
    } finally {
      setBusy(false);
    }
  };

  const label = on ? "관심 매물에서 빼기" : "관심 매물에 담기";
  if (variant === "text") {
    return (
      <button type="button" className={`btn sm fav${on ? " on" : ""} ${className}`} aria-pressed={on} aria-label={label} onClick={click}>
        <Icon name="heart" size={16} /> {on ? "관심 매물" : "관심"}
      </button>
    );
  }
  return (
    <button type="button" className={`fav-heart${on ? " on" : ""} ${className}`} aria-pressed={on} aria-label={label} title={label} onClick={click}>
      <Icon name="heart" size={18} />
    </button>
  );
}
