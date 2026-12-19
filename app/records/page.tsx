"use client";
import { useState } from "react";
import { useRecords } from "@/components/records/useRecords";
import { MatchesTab } from "@/components/records/MatchesTab";
import { PlayersTab } from "@/components/records/PlayersTab";
import { AnalysisTab } from "@/components/records/AnalysisTab";

type Tab = "matches" | "analysis" | "players";
const TABS: [Tab, string][] = [["matches", "記録"], ["analysis", "分析"], ["players", "選手"]];

export default function RecordsPage() {
  const { db, refresh } = useRecords();
  const [tab, setTab] = useState<Tab>("matches");
  if (!db) return <p style={{ padding: 16 }}>読み込み中…</p>;
  return (
    <>
      <div className="top">
        <h1>選手データ・傾向分析</h1>
        {db.mock && <span className="badge">サンプルデータ（APIキー未設定）</span>}
        <div className="chips">
          {TABS.map(([k, label]) => <button key={k} className={`chip ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>{label}</button>)}
        </div>
        <span style={{ flex: 1 }} />
        <a href="/">相手情報</a>
      </div>
      {tab === "matches" && <MatchesTab db={db} refresh={refresh} />}
      {tab === "analysis" && <AnalysisTab db={db} />}
      {tab === "players" && <PlayersTab db={db} refresh={refresh} />}
    </>
  );
}
