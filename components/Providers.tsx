"use client";
import { useEffect, useState } from "react";
import { registerCards } from "@/lib/cards";
import type { Card } from "@/lib/types";

/** 公式APIのカード一覧（新カード・進化・ヒーローの画像を含む）を読み込んでから画面を出す */
export function Providers({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    fetch("/api/cards")
      .then((r) => (r.ok ? r.json() : []))
      .then((list: Card[]) => registerCards(list))
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []);
  if (!ready) return <p style={{ padding: 16 }}>カード一覧を読み込み中…</p>;
  return <>{children}</>;
}
