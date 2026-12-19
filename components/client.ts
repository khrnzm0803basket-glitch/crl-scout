"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DB } from "@/lib/types";
import type { Analysis } from "@/lib/analysis";

export type State = DB & { mock: boolean };

/** 共有の状態を数秒ごとに取りに行く（スマホの入力がPCに反映される仕組み） */
export function useSharedState(intervalMs = 2000) {
  const [state, setState] = useState<State | null>(null);
  const last = useRef<string>("");
  const refresh = useCallback(async () => {
    const res = await fetch("/api/state", { cache: "no-store" });
    if (!res.ok) return;
    const s = (await res.json()) as State;
    if (s.updatedAt !== last.current) {
      last.current = s.updatedAt;
      setState(s);
    }
  }, []);
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, intervalMs);
    return () => clearInterval(id);
  }, [refresh, intervalMs]);
  return { state, refresh };
}

export function useAnalysis(tag: string | null, types: string[] = []) {
  const [data, setData] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const key = types.join(",");
  const load = useCallback(
    async (fresh = false) => {
      if (!tag) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/players/${encodeURIComponent(tag)}/analysis?types=${key}${fresh ? "&fresh=1" : ""}`);
        const j = await res.json();
        if (!res.ok) throw new Error(j.error ?? "取得に失敗しました");
        setData(j);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [tag, key],
  );
  useEffect(() => {
    setData(null);
    load();
  }, [load]);
  return { data, error, loading, reload: () => load(true) };
}

export async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? "失敗しました");
  return j;
}

export const TYPE_LABELS: Record<string, string> = {
  pathOfLegend: "ランクマッチ",
  PvP: "トロフィー",
  friendly: "フレンド",
  clanMate: "クランメイト",
  riverRaceDuel: "クラン対戦デュエル",
  riverRacePvP: "クラン対戦",
  boatBattle: "ボートバトル",
  challenge: "チャレンジ",
  tournament: "大会",
  casual1v1: "カジュアル",
};
export const typeLabel = (t: string) => TYPE_LABELS[t] ?? t;

export const pct = (x: number | null) => (x === null ? "-" : `${Math.round(x * 100)}%`);
