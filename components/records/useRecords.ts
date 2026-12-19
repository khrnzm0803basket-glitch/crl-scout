"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RecordsDB } from "@/lib/records";

export type RecordsState = RecordsDB & { mock: boolean };

/** 記録データを数秒ごとに取りに行く（スマホで入れた内容がPCにも出る） */
export function useRecords(intervalMs = 3000) {
  const [db, setDb] = useState<RecordsState | null>(null);
  const last = useRef("");
  const refresh = useCallback(async () => {
    const res = await fetch("/api/records", { cache: "no-store" });
    if (!res.ok) return;
    const s = (await res.json()) as RecordsState;
    if (s.updatedAt !== last.current) {
      last.current = s.updatedAt;
      setDb(s);
    }
  }, []);
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, intervalMs);
    return () => clearInterval(id);
  }, [refresh, intervalMs]);
  return { db, refresh };
}

export async function act(body: Record<string, unknown>) {
  const res = await fetch("/api/records", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? "失敗しました");
  return j;
}

export const playerLabel = (db: RecordsDB | null, tag: string) => {
  const p = db?.players.find((x) => x.tag === tag);
  return p?.name ?? "#" + tag;
};
export const SIDE_LABEL = { own: "担当", pro: "プロ", opponent: "相手" } as const;
export const KIND_LABEL = { practice: "練習", tournament: "大会" } as const;
